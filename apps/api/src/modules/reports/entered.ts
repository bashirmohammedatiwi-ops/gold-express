/** «الشحنات المدخلة»: ما دخل من فروع السائل كل يوم، ومن أدخله ومن أين، وما لم يصل المخزن بعد */
import {
  addDays,
  ENTRY_SOURCES,
  type EnteredBy,
  type EnteredCounts,
  type EnteredReport,
  type EnteredReportQuery,
  REPORT_DAYS,
  REPORT_ROWS,
} from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import { entryFacts, shipmentFacts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { sumFields } from "../dashboard/figures.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { ENTRIES, entriesOf } from "./entry-sums.ts";
import { NAMES, namesFrom } from "./report-names.ts";
import { inPlace } from "./report-places.ts";

const KEYS: Record<EnteredBy, SQL> = {
  day: ENTRIES.day,
  who: ENTRIES.userId,
  merchant: ENTRIES.merchantId,
  branch: ENTRIES.branchId,
};
/** المفتاح نفسه لشحنة واحدة */
const KEY_OF_ONE: Record<EnteredBy, SQL> = {
  day: sql`(${entryFacts.at} at time zone 'Asia/Baghdad')::date`,
  who: sql`${entryFacts.userId}`,
  merchant: sql`${entryFacts.merchantId}`,
  branch: sql`${entryFacts.branchId}`,
};
const NAMED = { who: "enteredBy", merchant: "merchant", branch: "fromBranch" } as const;
const FIELDS: (keyof EnteredCounts)[] = ["total", ...ENTRY_SOURCES, "notStored"];

interface Group extends EnteredCounts {
  key: string | null;
  sample: string;
}

export const enteredReport = (
  db: Db,
  actor: Actor,
  query: EnteredReportQuery,
  size = REPORT_ROWS,
): Promise<EnteredReport> =>
  db.asActor(actor, async (tx) => {
    const { by, page, from, to } = query;
    const rows = await groupsOf(tx, actor, query);
    const total = sumFields(rows, FIELDS);
    if (by === "day") {
      const known = new Map(rows.map((row) => [row.key, row]));
      const items = daysBetween(from, to).map((day) => ({
        ...{ key: day, name: day, days: [] },
        ...pick(known.get(day)),
      }));
      return { items, total, rows: items.length };
    }
    // المتساوون بترتيب ثابت، وإلا ظهر أحدهم في صفحتين
    rows.sort((a, b) => b.total - a.total || (a.key ?? "").localeCompare(b.key ?? ""));
    const shown = rows.slice((page - 1) * size, page * size);
    const names = await namesFrom(
      tx,
      shown.map(({ sample }) => sample),
      NAMES[NAMED[by]],
    );
    const perDay = await perDayOf(tx, actor, query, shown);
    const items = shown.map((row) => ({
      key: row.key,
      name: row.key === null ? "التجار" : (names.get(row.sample)?.name ?? "غير معروف"),
      ...pick(row),
      days: daysBetween(from, to).map((day) => perDay.get(`${row.key} ${day}`) ?? 0),
    }));
    return { items, total, rows: rows.length };
  });

const NOTHING = Object.fromEntries(FIELDS.map((field) => [field, 0])) as unknown as EnteredCounts;
const pick = (row: Group | undefined): EnteredCounts =>
  row ? (Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as EnteredCounts) : NOTHING;

const daysBetween = (from: string, to: string): string[] =>
  Array.from({ length: REPORT_DAYS }, (_, n) => addDays(from, n)).filter((day) => day <= to);

type Columns = Record<"branchId" | "merchantId" | "userId", PgColumn>;
const wanted =
  (actor: Actor, { regionId, branchId, merchantId, enteredBy }: EnteredReportQuery) =>
  (columns: Columns) =>
    and(
      inPlace(actor, columns.branchId, { regionId, branchId }),
      merchantId ? eq(columns.merchantId, merchantId) : undefined,
      enteredBy ? eq(columns.userId, enteredBy) : undefined,
    );
const entries = (tx: Tx, actor: Actor, query: EnteredReportQuery): Promise<SQL> =>
  entriesOf(tx, {
    ...{ from: query.from, to: query.to, where: wanted(actor, query) },
    needs: {
      user: query.by === "who" || query.enteredBy !== undefined,
      merchant: query.by === "merchant" || query.merchantId !== undefined,
    },
  });

/** عدد كل يوم لكل صف ظاهر، بمفتاح «الصف اليوم» */
async function perDayOf(
  tx: Tx,
  actor: Actor,
  query: EnteredReportQuery,
  shown: Group[],
): Promise<Map<string, number>> {
  const key = KEYS[query.by];
  // الملف فيه كل الصفوف، فلا حاجة إلى سردها
  const isPage = shown.length <= REPORT_ROWS;
  const keys = shown.flatMap((row) => row.key ?? []);
  const { rows } = await tx.execute<{ key: string | null; day: string; n: number }>(
    sql`select ${key}::text as key, ${ENTRIES.day}::text as day, sum(${ENTRIES.count})::int as n
      from ${await entries(tx, actor, query)}
      where ${isPage ? sql`(${key}::text = any (${sql.param(keys)}::text[]) or ${key} is null)` : sql`true`}
      group by ${key}, ${ENTRIES.day}`,
  );
  return new Map(rows.map((row) => [`${row.key} ${row.day}`, row.n]));
}

async function groupsOf(tx: Tx, actor: Actor, query: EnteredReportQuery): Promise<Group[]> {
  const key = KEYS[query.by];
  const count = sql`coalesce(sum(${ENTRIES.count})`;
  const sources = ENTRY_SOURCES.map(
    (source) =>
      sql`${count} filter (where ${ENTRIES.source} = ${source}), 0)::int as ${sql.identifier(source)}`,
  );
  const { rows } = await tx.execute<Omit<Group, "notStored"> & Record<string, unknown>>(
    sql`select ${key}::text as key, sum(${ENTRIES.count})::int as total, ${sql.join(sources, sql`, `)},
        max(${ENTRIES.lastId}) as sample
      from ${await entries(tx, actor, query)} group by ${key}`,
  );
  // المفتوح قليل وله فهرسه، فيُبدأ منه ويُسأل عن دخول كل واحدة. بلا lateral تقرأ القاعدة ما دخل في الشهر كله
  const one = KEY_OF_ONE[query.by];
  const { rows: waiting } = await tx.execute<{ key: string | null; n: number }>(
    sql`select ${one}::text as key, count(*)::int as n
      from (select ${shipmentFacts.id} from ${shipmentFacts}
        where ${shipmentFacts.status} in ('new', 'picked_up')
          and ${and(...onDays(shipmentFacts.createdAt, query.from, query.to))} offset 0) as fresh
      cross join lateral (select * from ${entryFacts} where ${and(
        sql`${entryFacts.shipmentId} = fresh.id`,
        ...onDays(entryFacts.at, query.from, query.to),
        wanted(actor, query)(entryFacts),
      )} offset 0) as ${sql.identifier("entry_facts")}
      group by ${one}`,
  );
  const notStored = new Map(waiting.map((row) => [row.key, row.n]));
  return rows.map((row) => ({ ...row, notStored: notStored.get(row.key) ?? 0 }) as Group);
}
