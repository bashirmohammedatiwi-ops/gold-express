/** أرقام الأيام من branch_days، وأين تقف الشحنات المفتوحة الآن */
import type { Standing, Status } from "@dahab/shared";
import { and, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { branchDays, shipments } from "../../db/schema/index.ts";
import { IS_LATE, IS_OPEN } from "../../lib/scope.ts";

export const DAY_FIELDS = [
  "created",
  "outForDelivery",
  "delivered",
  "deliveredOfOut",
  "forced",
  "failed",
  "returned",
  "collected",
] as const;
type DayField = (typeof DAY_FIELDS)[number];

const NOTHING_OPEN: Standing = {
  fresh: 0,
  pickedUp: 0,
  atWarehouse: 0,
  inTransit: 0,
  outForDelivery: 0,
  late: 0,
  needsArea: 0,
};
export const STANDING_FIELDS = Object.keys(NOTHING_OPEN) as (keyof Standing)[];

export const onDay = <T extends { day: string }>(rows: T[], day: string) =>
  rows.filter((row) => row.day === day);

export const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

export async function todayInBaghdad(tx: Tx): Promise<string> {
  const { rows } = await tx.execute<{ day: string }>(
    sql`select (now() at time zone 'Asia/Baghdad')::date::text as day`,
  );
  return onlyRow(rows).day;
}

export function sumFields<K extends string>(rows: Record<K, number>[], keys: readonly K[]) {
  return Object.fromEntries(
    keys.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)]),
  ) as Record<K, number>;
}

/** صف لكل يوم حتى لو لم يحدث فيه شيء، فلا يختفي يوم من الرسم */
export function daysOf(tx: Tx, ids: number[], lastDay: string, length: number) {
  return tx
    .select({
      day: sql<string>`g.day::date::text`,
      branchId: branchDays.branchId,
      ...(Object.fromEntries(
        DAY_FIELDS.map((key) => [
          key,
          sql<number>`coalesce(${branchDays[key]}, 0)`.mapWith(Number),
        ]),
      ) as Record<DayField, SQL<number>>),
    })
    .from(
      sql`generate_series(${lastDay}::date - ${length - 1}::int, ${lastDay}::date, '1 day') as g(day)`,
    )
    .leftJoin(
      branchDays,
      and(
        sql`${branchDays.day} = g.day::date`,
        ids.length ? inArray(branchDays.branchId, ids) : sql`false`,
      ),
    );
}

/** الشحنات المفتوحة الآن في كل فرع. ما بلا منطقة يُحسب على فرع المصدر لأنه من يصلحه */
export async function standingsOf(tx: Tx, ids: number[]): Promise<Map<number, Standing>> {
  if (ids.length === 0) return new Map();
  const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
  const is = (status: Status) => count(sql`${shipments.status} = ${status}`);
  const rows = await tx
    .select({
      branchId: shipments.currentBranchId,
      fresh: is("new"),
      pickedUp: is("picked_up"),
      atWarehouse: is("at_warehouse"),
      inTransit: is("in_transit"),
      outForDelivery: is("out_for_delivery"),
      late: count(IS_LATE),
    })
    .from(shipments)
    .where(and(inArray(shipments.currentBranchId, ids), IS_OPEN))
    .groupBy(shipments.currentBranchId);
  const unplaced = await tx
    .select({ branchId: shipments.originBranchId, n: sql<number>`count(*)::int` })
    .from(shipments)
    .where(and(isNull(shipments.areaId), IS_OPEN, inArray(shipments.originBranchId, ids)))
    .groupBy(shipments.originBranchId);

  const result = new Map<number, Standing>(ids.map((id) => [id, { ...NOTHING_OPEN }]));
  for (const { branchId, ...row } of rows) result.set(branchId, { ...row, needsArea: 0 });
  for (const { branchId, n } of unplaced) {
    const standing = result.get(branchId);
    if (standing) standing.needsArea = n;
  }
  return result;
}
