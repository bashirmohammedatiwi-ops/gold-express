/** خط النقد: رصيد كل محطة من الدفتر، ومن يحمل فيها */
import {
  CASH_STOP_CODES,
  CASH_STOPS,
  type CashStop,
  type CashStopCode,
  cashLineQuery,
  cashStopSchema,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { accounts, branches, users } from "../../db/schema/index.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import { allow } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { countsCash, receivesCash } from "../../lib/hidden-cash.ts";
import { branchesInScope, branchNameOf, inBranches, qualified } from "../../lib/scope.ts";
import { uncountedBoxes } from "../money-reports/own-box.ts";
import { moneyHeaders, moneyReader } from "./money-reader.ts";

/** ما يظهر من أصحاب كل محطة */
const SHOWN = 10;

const owner = qualified(accounts.userId);
/** أقدم تسليم لم يُعدّ نقده */
const heldSince = sql<Date | null>`(select min(d.at) from merchant_dues d
  where d.courier_id = ${owner} and d.cash_at is null and d.void_at is null)`;
/** أقدم ما خرج باسمه ولم يصل: توريد أرسله، أو دفعة تاجر يحملها */
const sentSince = sql<Date | null>`least(
  (select min(t.sent_at) from cash_transfers t where t.sender_id = ${owner} and t.status = 'sent'),
  (select min(p.out_at) from payouts p where p.carrier_id = ${owner} and p.status = 'out'))`;

/** place: فرع النقد. للصندوق فرعه هو، فمن يغطي فرعاً آخر له فيه صندوق غير صندوق فرعه */
const STOPS: Record<
  CashStopCode,
  { where: SQL | undefined; since: SQL<Date | null>; place: PgColumn }
> = {
  couriers: {
    where: eq(accounts.kind, "courier_cash"),
    since: heldSince,
    place: users.branchId,
  },
  branches: {
    // نقد القديم في درج وحده، ويُعرض مع صندوق صاحبه
    where: and(inArray(accounts.kind, ["cash_box", "old_cash"]), isNotNull(accounts.branchId)),
    since: sql`null::timestamptz`,
    place: accounts.branchId,
  },
  on_the_way: {
    where: eq(accounts.kind, "cash_in_transit"),
    since: sentSince,
    place: users.branchId,
  },
  company: {
    where: and(eq(accounts.kind, "cash_box"), isNull(accounts.branchId)),
    since: sql`null::timestamptz`,
    place: accounts.branchId,
  },
};

const cashLine = (
  db: Db,
  actor: Actor,
  branchId: number | undefined,
  size = SHOWN,
): Promise<CashStop[]> =>
  db.asActor(actor, async (tx) => {
    if (
      branchId !== undefined &&
      !(await tx.$count(branches, and(eq(branches.id, branchId), branchesInScope(actor))))
    )
      throw notFound("الفرع");
    // الحسابات تُقرأ بصلاحية الدفتر، فالنطاق شرط مكتوب هنا
    return elevated(tx, async () => {
      const inPlace = (place: PgColumn) =>
        and(inBranches(actor, place), branchId ? eq(place, branchId) : undefined);
      const seen = CASH_STOP_CODES.filter(
        (code) => code !== "company" || (actor.scope === "company" && !branchId),
      );
      const stops: CashStop[] = [];
      for (const code of seen) stops.push(await stopOf(tx, code, inPlace(STOPS[code].place), size));
      const own = await uncountedBoxes(tx, actor);
      const isOwnIn = (code: CashStopCode) =>
        own.some((box) =>
          box.branchId === null
            ? code === "company"
            : code === "branches" && (!branchId || box.branchId === branchId),
        );
      return stops.map((stop) => {
        if (stop.count === 0) return stop;
        if (willCount(actor, stop.code)) return withoutAmounts(stop);
        return isOwnIn(stop.code) ? withoutAmounts(stop, actor.id) : stop;
      });
    });
  });

/**
 * ما سيعدّه من يسأل. مدير الفرع يشهد على إقفال المندوب، والإدارة لا تقف أمامه.
 * ومن يستلم التوريد لا يرى ما خرج، ولا صناديق الفروع: صندوق نقص في لحظة الإرسال يقول كم أُرسل.
 */
function willCount(actor: Actor, code: CashStopCode): boolean {
  if (code === "couriers") return actor.scope === "branch" && countsCash(actor);
  if (code === "on_the_way") return receivesCash(actor);
  return code === "branches" && actor.scope === "company" && receivesCash(actor);
}

/** كلها، أو صندوقه وحده ومعه المجموع الذي يكشفه */
const withoutAmounts = (stop: CashStop, ownerId?: string): CashStop => ({
  ...stop,
  amount: null,
  holders: stop.holders.map((holder) =>
    ownerId === undefined || holder.userId === ownerId ? { ...holder, amount: null } : holder,
  ),
});

async function stopOf(
  tx: Tx,
  code: CashStopCode,
  isInPlace: SQL | undefined,
  size: number,
): Promise<CashStop> {
  const { where, since, place } = STOPS[code];
  const held = and(where, ne(accounts.balance, 0), isInPlace);
  const holders = tx
    .select({
      userId: users.id,
      name: users.fullName,
      branchName: branchNameOf(place).as("branch_name"),
      amount: sql<number>`sum(${accounts.balance})`.mapWith(Number).as("amount"),
      since: since.as("since"),
      // مجموع المحطة كلها، لا ما ظهر منها فقط
      sum: sql<number>`sum(sum(${accounts.balance})) over ()`.mapWith(Number).as("sum"),
      count: sql<number>`count(*) over ()`.mapWith(Number).as("count"),
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(held)
    .groupBy(users.id, accounts.userId, place)
    .as("holders");
  const rows = await tx
    .select()
    .from(holders)
    .orderBy(
      sql`${holders.since} asc nulls last`,
      desc(holders.amount),
      asc(holders.userId),
      holders.branchName,
    )
    .limit(size);
  return {
    code,
    amount: rows[0]?.sum ?? 0,
    count: rows[0]?.count ?? 0,
    holders: rows.map(({ userId, name, branchName, amount, since }) => ({
      userId,
      name,
      branchName,
      amount,
      since: since === null ? null : new Date(since).toISOString(),
    })),
  };
}

type HolderRow = CashStop["holders"][number] & Pick<CashStop, "code">;
const HOLDERS: Column<HolderRow>[] = [
  { label: "أين", value: ({ code }) => CASH_STOPS[code] },
  { label: "بعهدة", width: 22, value: ({ name }) => name },
  { label: "الفرع", width: 14, value: ({ branchName }) => branchName },
  { label: "المبلغ (د.ع)", kind: "number", value: ({ amount }) => amount, total: true },
  { label: "منذ", kind: "moment", value: ({ since }) => since },
];

export function cashLineRoutes(app: App, exporter: Exporter, db: Db): void {
  app.get(
    "/api/cash-line",
    {
      onRequest: allow("money.read"),
      schema: {
        headers: moneyHeaders,
        querystring: cashLineQuery,
        response: { 200: z.array(cashStopSchema) },
      },
    },
    async (request, reply) => cashLine(db, moneyReader(request, reply), request.query.branchId),
  );
  exporter.route(app, {
    name: "cash-line",
    permissions: ["money.read"],
    query: cashLineQuery,
    filters: ({ branchId }) => [["الفرع", named("branch", branchId)]],
    read: async (actor, { branchId }, maxRows) => {
      const stops = await cashLine(db, actor, branchId, maxRows);
      const rows = stops.flatMap(({ code, holders }) =>
        holders.map((holder) => ({ code, ...holder })),
      );
      return {
        title: "أين النقد الآن",
        sheets: [sheet("أصحاب النقد", HOLDERS, rows.slice(0, maxRows))],
        complete:
          rows.length <= maxRows && stops.every(({ count, holders }) => count === holders.length),
      };
    },
  });
}
