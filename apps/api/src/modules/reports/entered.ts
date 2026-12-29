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
import type { Db, Tx } from "../../db/client.ts";
import { entryFacts, shipmentFacts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchIdsOfRegion, inBranches } from "../../lib/scope.ts";
import { sumFields } from "../dashboard/figures.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { NAMES, namesFrom } from "./report-names.ts";

const KEYS: Record<EnteredBy, SQL> = {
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
        ...{ key: day, name: day },
        ...pick(known.get(day)),
      }));
      return { items, total, rows: items.length };
    }
    rows.sort((a, b) => b.total - a.total);
    const shown = rows.slice((page - 1) * size, page * size);
    const names = await namesFrom(
      tx,
      shown.map(({ sample }) => sample),
      NAMES[NAMED[by]],
    );
    const items = shown.map((row) => ({
      key: row.key,
      name: row.key === null ? "التجار" : (names.get(row.sample)?.name ?? "غير معروف"),
      ...pick(row),
    }));
    return { items, total, rows: rows.length };
  });

const NOTHING = Object.fromEntries(FIELDS.map((field) => [field, 0])) as unknown as EnteredCounts;
const pick = (row: Group | undefined): EnteredCounts =>
  row ? (Object.fromEntries(FIELDS.map((field) => [field, row[field]])) as EnteredCounts) : NOTHING;

const daysBetween = (from: string, to: string): string[] =>
  Array.from({ length: REPORT_DAYS }, (_, n) => addDays(from, n)).filter((day) => day <= to);

async function groupsOf(
  tx: Tx,
  actor: Actor,
  { by, from, to, regionId, branchId, merchantId }: EnteredReportQuery,
): Promise<Group[]> {
  const key = KEYS[by];
  const entered = and(
    inBranches(actor, entryFacts.branchId),
    regionId ? sql`${entryFacts.branchId} in ${branchIdsOfRegion(regionId)}` : undefined,
    branchId ? eq(entryFacts.branchId, branchId) : undefined,
    merchantId ? eq(entryFacts.merchantId, merchantId) : undefined,
    ...onDays(entryFacts.at, from, to),
  );
  const sources = ENTRY_SOURCES.map(
    (source) =>
      sql`(count(*) filter (where ${entryFacts.source} = ${source}))::int as ${sql.identifier(source)}`,
  );
  const { rows } = await tx.execute<Omit<Group, "notStored"> & Record<string, unknown>>(
    sql`select ${key}::text as key, count(*)::int as total, ${sql.join(sources, sql`, `)},
        max(${entryFacts.shipmentId}) as sample
      from ${entryFacts} where ${entered} group by ${key}`,
  );
  // المفتوح قليل وله فهرسه، فيُبدأ منه
  const { rows: waiting } = await tx.execute<{ key: string | null; n: number }>(
    sql`select ${key}::text as key, count(*)::int as n
      from (select ${shipmentFacts.id} from ${shipmentFacts}
        where ${shipmentFacts.status} in ('new', 'picked_up')
          and ${and(...onDays(shipmentFacts.createdAt, from, to))} offset 0) as fresh
      join ${entryFacts} on ${entryFacts.shipmentId} = fresh.id
      where ${entered} group by ${key}`,
  );
  const notStored = new Map(waiting.map((row) => [row.key, row.n]));
  return rows.map((row) => ({ ...row, notStored: notStored.get(row.key) ?? 0 }) as Group);
}
