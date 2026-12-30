/**
 * الأرباح: كل فرع أو محافظة من مجاميع الأيام، وتجار الفرع وشحناتهم من أسطر الربح.
 * كلها من قيود الدفتر، تجمعها القاعدة معه. فيها أجور وكلف وحدها، ومن الأجور واحدة هي نقد عند
 * المندوب: ما دفعه من رفض. تدخل لمن يعدّ نقده بعد أن يعدّه.
 */
import {
  GOVERNORATES,
  type Governorate,
  PROFIT_PART_CODES,
  PROFIT_PARTS,
  type ProfitLine,
  type ProfitLines,
  type ProfitLinesQuery,
  type ProfitPart,
  type ProfitParts,
  type ProfitQuery,
  type ProfitReport,
  type ProfitRow,
  profitOf,
  TRANSPORT_CATEGORIES,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  branches,
  expenses,
  ledgerEntries,
  merchantDues,
  merchants,
  profitDays,
  profitLines,
  shipments,
  trips,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { PAGE } from "../../lib/page.ts";
import { paperOf } from "../../lib/papers.ts";
import { branchIdsOfRegion, inBranches } from "../../lib/scope.ts";
import { sumFields } from "../dashboard/figures.ts";
import { onDays } from "../shipments/shipment-filters.ts";

type Sums = Record<ProfitPart, number>;
type Place = Pick<ProfitQuery, "regionId" | "branchId" | "office" | "governorate">;

export const profitReport = (
  db: Db,
  actor: Actor,
  query: ProfitQuery,
  size = PAGE,
): Promise<ProfitReport> =>
  db.asActor(actor, (tx) =>
    query.by === "merchant" ? ofMerchants(tx, actor, query, size) : ofPlaces(tx, actor, query),
  );

/** ما ليس عن شحنة يُحسب على محافظة فرعه. وما في الإدارة العامة لا محافظة له */
const placeOf = (column: PgColumn) =>
  sql<Governorate | null>`coalesce(${column}, ${branches.governorate})`;

const placedIn = (
  actor: Actor,
  branchId: PgColumn,
  { regionId, branchId: one, office }: Place,
): (SQL | undefined)[] => [
  inBranches(actor, branchId),
  one ? eq(branchId, one) : undefined,
  regionId ? inArray(branchId, branchIdsOfRegion(regionId)) : undefined,
  office ? isNull(branchId) : undefined,
];

/** حق هذا السطر: أجرة دفعها من رفض، ونقدها ما زال مع المندوب */
const waitsForCount = and(
  eq(merchantDues.kind, "return_paid"),
  isNull(merchantDues.cashAt),
  isNull(merchantDues.voidAt),
  eq(merchantDues.shipmentId, profitLines.shipmentId),
  eq(merchantDues.at, profitLines.at),
  eq(profitLines.kind, "return_paid"),
);
const counted = (actor: Actor): SQL | undefined =>
  countsCash(actor)
    ? sql`(${profitLines.kind} <> 'return_paid'
        or not exists (select from ${merchantDues} where ${waitsForCount}))`
    : undefined;

/** مجاميع الأيام لا تعرف ما عُدّ، فيُطرح منها ما ينتظر */
async function waitingFees(tx: Tx, actor: Actor, query: ProfitQuery, key: SQL<string | null>) {
  if (!countsCash(actor)) return new Map<string | null, number>();
  const rows = await tx
    .select({ key, fees: sql<number>`sum(${profitLines.fees})`.mapWith(Number) })
    .from(merchantDues)
    .innerJoin(profitLines, and(waitsForCount, eq(profitLines.branchId, merchantDues.branchId)))
    .leftJoin(branches, eq(branches.id, profitLines.branchId))
    .where(linesIn(actor, query))
    .groupBy(key);
  return new Map(rows.map((row) => [row.key, row.fees]));
}

async function ofPlaces(tx: Tx, actor: Actor, query: ProfitQuery): Promise<ProfitReport> {
  const isBranch = query.by === "branch";
  const place = placeOf(profitDays.governorate);
  // الإدارة العامة صف وحده في القائمتين
  const key = isBranch
    ? sql<string | null>`${profitDays.branchId}::text`
    : sql<string | null>`${place}`;
  const partOf = (part: ProfitPart) => {
    const isIn = inArray(profitDays.kind, [...PROFIT_PARTS[part].accounts]);
    const sum = sql`coalesce(sum(${profitDays.amount}) filter (where ${isIn}), 0)`;
    // في الجدول ما زاد به الربح، والكلفة هنا موجبة
    return (part === "fees" ? sql<number>`${sum}` : sql<number>`-${sum}`).mapWith(Number);
  };
  const found = await tx
    .select({ key, ...partsBy(partOf) })
    .from(profitDays)
    .leftJoin(branches, eq(branches.id, profitDays.branchId))
    .where(
      and(
        sql`${profitDays.day} between ${query.from} and ${query.to}`,
        ...placedIn(actor, profitDays.branchId, query),
        query.governorate ? eq(place, query.governorate) : undefined,
      ),
    )
    .groupBy(key);
  const transport = await transportOf(tx, actor, query);
  const waiting = await waitingFees(
    tx,
    actor,
    query,
    isBranch ? sql`${profitLines.branchId}::text` : sql`${placeOf(profitLines.governorate)}`,
  );
  const tripCost = await tripCostOf(tx, actor, query);
  const names = isBranch ? await branchNames(tx, found) : new Map<string, string>();
  const items = found
    .map(({ key: of, ...parts }): ProfitRow => {
      const governorate = isBranch ? null : (of as Governorate | null);
      return {
        id: isBranch && of !== null ? Number(of) : null,
        governorate,
        name:
          of === null
            ? "الإدارة العامة"
            : governorate
              ? GOVERNORATES[governorate]
              : (names.get(of) ?? ""),
        ...withProfit({ ...parts, fees: parts.fees - (waiting.get(of) ?? 0) }),
        transport: transport.get(of) ?? 0,
        tripCost: tripCost.get(of) ?? 0,
      };
    })
    .sort((a, b) => b.profit - a.profit || a.name.localeCompare(b.name, "ar"));
  return { items, total: sumFields(items, SUMMED), count: items.length };
}

const SUMMED = [...PROFIT_PART_CODES, "profit", "transport", "tripCost"] as const;

/** ما دُفع على النقل من مصروفات الأيام نفسها، بيوم دفعه كما في الدفتر */
async function transportOf(tx: Tx, actor: Actor, query: ProfitQuery) {
  const key =
    query.by === "branch"
      ? sql<string | null>`${expenses.branchId}::text`
      : sql<string | null>`${branches.governorate}`;
  const rows = await tx
    .select({ key, amount: sql<number>`sum(${expenses.amount})`.mapWith(Number) })
    .from(expenses)
    .leftJoin(branches, eq(branches.id, expenses.branchId))
    .where(
      and(
        eq(expenses.status, "paid"),
        inArray(expenses.category, [...TRANSPORT_CATEGORIES]),
        ...onDays(expenses.paidAt, query.from, query.to),
        ...placedIn(actor, expenses.branchId, query),
        query.governorate ? eq(branches.governorate, query.governorate) : undefined,
      ),
    )
    .groupBy(key);
  return new Map(rows.map((row) => [row.key, row.amount]));
}

/** ما حسبته المسارات لرحلات انطلقت في هذه الأيام. بجانب المدفوع، ولا يُطرح معه */
async function tripCostOf(tx: Tx, actor: Actor, query: ProfitQuery) {
  // الإدارة العامة لا تخرج منها رحلات
  if (query.office) return new Map<string | null, number>();
  const key =
    query.by === "governorate"
      ? sql<string | null>`${branches.governorate}`
      : sql<string | null>`${trips.fromBranchId}::text`;
  const rows = await tx
    .select({ key, amount: sql<number>`coalesce(sum(${trips.cost}), 0)`.mapWith(Number) })
    .from(trips)
    .innerJoin(branches, eq(branches.id, trips.fromBranchId))
    .where(
      and(
        ...onDays(trips.leftAt, query.from, query.to),
        ...placedIn(actor, trips.fromBranchId, query),
        query.governorate ? eq(branches.governorate, query.governorate) : undefined,
      ),
    )
    .groupBy(key);
  return new Map(rows.map((row) => [row.key, row.amount]));
}

async function branchNames(tx: Tx, rows: { key: string | null }[]): Promise<Map<string, string>> {
  const ids = rows.flatMap(({ key }) => (key === null ? [] : [Number(key)]));
  const named = await tx
    .select({ id: branches.id, name: branches.name })
    .from(branches)
    .where(inArray(branches.id, ids));
  return new Map(named.map(({ id, name }) => [String(id), name]));
}

const partsBy = <Value>(of: (part: ProfitPart) => Value) =>
  Object.fromEntries(PROFIT_PART_CODES.map((part) => [part, of(part)])) as Record<
    ProfitPart,
    Value
  >;
/** القاعدة تعيد -0 لكلفة لم تكن */
const withProfit = (parts: Sums): ProfitParts => ({
  ...partsBy((part) => parts[part] || 0),
  profit: profitOf(parts) || 0,
});

const lineSum = (part: ProfitPart) =>
  sql<number>`coalesce(sum(${profitLines[part]}), 0)`.mapWith(Number);
/** مجموع كل الصفوف مع كل صفحة منها */
const allSum = (part: ProfitPart) =>
  sql<number>`coalesce(sum(sum(${profitLines[part]})) over (), 0)`.mapWith(Number);
const LINE_SUMS = partsBy(lineSum);
const ALL_SUMS = Object.fromEntries(
  PROFIT_PART_CODES.map((part) => [`all_${part}`, allSum(part)]),
) as Record<`all_${ProfitPart}`, SQL<number>>;
const PROFIT = sql`(${sql.join(
  PROFIT_PART_CODES.map((part) =>
    part === "fees"
      ? sql`coalesce(sum(${profitLines[part]}), 0)`
      : sql`coalesce(sum(-${profitLines[part]}), 0)`,
  ),
  sql` + `,
)})`;
const COUNT = sql<number>`(count(*) over ())::int`;

const linesIn = (actor: Actor, query: Place & Pick<ProfitQuery, "from" | "to">) =>
  and(
    ...onDays(profitLines.at, query.from, query.to),
    ...placedIn(actor, profitLines.branchId, query),
    query.governorate ? eq(placeOf(profitLines.governorate), query.governorate) : undefined,
  );

type AllSums = Record<`all_${ProfitPart}`, number>;
const totalOf = (first: AllSums | undefined): ProfitParts =>
  withProfit(partsBy((part) => first?.[`all_${part}`] ?? 0));

async function ofMerchants(
  tx: Tx,
  actor: Actor,
  query: ProfitQuery,
  size: number,
): Promise<ProfitReport> {
  const found = await tx
    .select({ id: profitLines.merchantId, ...LINE_SUMS, ...ALL_SUMS, count: COUNT })
    .from(profitLines)
    .leftJoin(branches, eq(branches.id, profitLines.branchId))
    .where(and(linesIn(actor, query), counted(actor)))
    .groupBy(profitLines.merchantId)
    .orderBy(desc(PROFIT), asc(profitLines.merchantId))
    .limit(size)
    .offset((query.page - 1) * size);
  const names = await merchantNames(
    tx,
    found.map(({ id }) => id),
  );
  const sumOf = (spent: Map<string | null, number>) =>
    [...spent.values()].reduce((sum, amount) => sum + amount, 0);
  const transport = sumOf(await transportOf(tx, actor, { ...query, by: "branch" }));
  const tripCost = sumOf(await tripCostOf(tx, actor, query));
  return {
    items: found.map((row) => ({
      id: row.id,
      governorate: null,
      name: row.id === null ? "بلا تاجر" : (names.get(row.id) ?? ""),
      ...withProfit(row),
      // المصروفات كلها في السطر الذي لا تاجر له
      transport: row.id === null ? transport : 0,
      tripCost: row.id === null ? tripCost : 0,
    })),
    total: { ...totalOf(found[0]), transport, tripCost },
    count: found[0]?.count ?? 0,
  };
}

/** لملف التاجر: ربحنا منه في هذه الأيام، ومن كم شحنة. من له فروع يرى ما وقع فيها وحده */
export async function profitFrom(
  tx: Tx,
  actor: Actor,
  merchantId: number,
  { from, to }: Pick<ProfitQuery, "from" | "to">,
): Promise<ProfitParts & { delivered: number }> {
  const { delivered, ...parts } = onlyRow(
    await tx
      .select({
        ...LINE_SUMS,
        delivered: sql<number>`count(distinct ${profitLines.shipmentId})
          filter (where ${profitLines.fees} > 0)`.mapWith(Number),
      })
      .from(profitLines)
      .where(
        and(
          eq(profitLines.merchantId, merchantId),
          ...onDays(profitLines.at, from, to),
          inBranches(actor, profitLines.branchId),
          counted(actor),
        ),
      ),
  );
  return { ...withProfit(parts), delivered };
}

/** الفرع يسلّم لتجار يُحاسَبون في غيره، ويرى أسماءهم على شحناتهم */
const merchantNames = (tx: Tx, ids: (number | null)[]): Promise<Map<number, string>> =>
  elevated(tx, async () => {
    const named = await tx
      .select({ id: merchants.id, name: merchants.name })
      .from(merchants)
      .where(
        inArray(
          merchants.id,
          ids.filter((id) => id !== null),
        ),
      );
    return new Map(named.map(({ id, name }) => [id, name]));
  });

/** شحنات تاجر في الفرع، أو ما ليس لتاجر. كل شحنة سطر واحد ولو تغيّر ربحها أكثر من مرة */
export const profitLinesOf = (
  db: Db,
  actor: Actor,
  query: ProfitLinesQuery,
  size = PAGE,
): Promise<ProfitLines> =>
  db.asActor(actor, async (tx) => {
    // ما ليس عن شحنة لا يُجمع مع غيره
    const key = sql`coalesce(${profitLines.shipmentId}, -${profitLines.entryId})`;
    const last = sql<number>`max(${profitLines.entryId})`.mapWith(Number);
    const at = sql<Date>`max(${profitLines.at})`.mapWith(profitLines.at);
    const found = await tx
      .select({ entryId: last, at, ...LINE_SUMS, ...ALL_SUMS, count: COUNT })
      .from(profitLines)
      .leftJoin(branches, eq(branches.id, profitLines.branchId))
      .where(
        and(
          linesIn(actor, query),
          counted(actor),
          query.merchantId ? eq(profitLines.merchantId, query.merchantId) : undefined,
          query.noMerchant ? isNull(profitLines.merchantId) : undefined,
        ),
      )
      .groupBy(key)
      .orderBy(desc(at), desc(last))
      .limit(size)
      .offset((query.page - 1) * size);
    const abouts = await entriesOf(tx, query, found);
    const { merchantId = null } = query;
    return {
      items: found.map((row): ProfitLine => {
        const about = abouts.get(row.entryId);
        if (!about) throw new Error(`profit line of a missing entry ${row.entryId}`);
        return {
          ...withProfit(row),
          at: row.at.toISOString(),
          kind: about.kind,
          note: about.note,
          paper: paperOf({ ...about, difference: null, carrierId: null }),
        };
      }),
      total: totalOf(found[0]),
      count: found[0]?.count ?? 0,
      // تاجر لم يعمل معه الفرع لا يُعرف اسمه من رقمه
      name: found[0]
        ? ((await merchantNames(tx, [merchantId])).get(merchantId ?? 0) ?? null)
        : null,
    };
  });

/** القيود بأوراقها. الدفتر مقسم بالشهر، فالأيام تحصر ما يُقرأ */
async function entriesOf(
  tx: Tx,
  { from, to }: Pick<ProfitLinesQuery, "from" | "to">,
  rows: { entryId: number }[],
) {
  const found = await tx
    .select({
      id: ledgerEntries.id,
      kind: ledgerEntries.kind,
      documentId: ledgerEntries.documentId,
      note: ledgerEntries.note,
      shipmentNumber: shipments.number,
    })
    .from(ledgerEntries)
    .leftJoin(shipments, eq(shipments.id, ledgerEntries.shipmentId))
    .where(
      and(
        inArray(
          ledgerEntries.id,
          rows.map(({ entryId }) => entryId),
        ),
        ...onDays(ledgerEntries.at, from, to),
      ),
    );
  return new Map(found.map((entry) => [entry.id, entry]));
}
