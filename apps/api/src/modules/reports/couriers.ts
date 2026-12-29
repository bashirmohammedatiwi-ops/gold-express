/**
 * «أداء المندوبين»: زياراتهم بنتيجتها من courier_visits، وساعات تسليمهم من الشحنات، وعدد إقفالات
 * نقدهم التي بقي فيها فرق. نقد لم يُعدّ بعد لا يدخل هنا بأي شكل، فلا يعرف من يعدّه شيئاً منه.
 */
import {
  addDays,
  attemptSuccess,
  type CouriersBy,
  type CouriersReport,
  type CouriersReportQuery,
  can,
  REPORT_ROWS,
} from "@dahab/shared";
import { and, eq, isNotNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import { cashClosings, courierVisits, shipmentFacts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { factsInScope } from "./cohort.ts";
import { peopleNamed } from "./people-names.ts";
import { inPlace } from "./report-places.ts";

interface Group {
  key: string;
  delivered: number;
  failed: number;
  differences: number | null;
}
type Row = CouriersReport["items"][number];

export const couriersReport = (
  db: Db,
  actor: Actor,
  query: CouriersReportQuery,
  size = REPORT_ROWS,
): Promise<CouriersReport> =>
  db.asActor(actor, async (tx) => {
    const { by, page } = query;
    const groups = await groupsOf(tx, actor, query);
    const sorted = by === "day" ? groups : groups.sort(ORDER[query.sort]);
    const shown = by === "day" ? sorted : sorted.slice((page - 1) * size, page * size);
    const keys = shown.map(({ key }) => key);
    // أيام الشركة كلها وسيطها لا يقول شيئاً عن أحد، وترتيب مليون شحنة له ثقيل
    const isOne = by === "courier" || query.courierId !== undefined;
    const hours = isOne ? await hoursOf(tx, actor, query, keys) : null;
    const work =
      by === "day" ? await crewOf(tx, actor, query) : await daysOf(tx, actor, query, keys);
    const names = by === "day" ? new Map() : await peopleNamed(tx, keys);
    const sum = (of: (row: Group) => number) => groups.reduce((all, row) => all + of(row), 0);
    return {
      items: shown.map((row) => ({
        ...row,
        name: names.get(row.key)?.name ?? row.key,
        note: names.get(row.key)?.branch ?? null,
        hours: hours && (hours.get(row.key) ?? { value: null, sample: 0 }),
        ...(work.get(row.key) ?? { worked: 0, days: [] }),
      })),
      total: {
        delivered: sum(({ delivered }) => delivered),
        failed: sum(({ failed }) => failed),
        differences: seesCash(actor) ? sum(({ differences }) => differences ?? 0) : null,
      },
      rows: groups.length,
    };
  });

/** من لم يعمل كفاية ليُحكم عليه لا يتصدر «الأقل نجاحاً» */
const FEW_VISITS = 10;
const successOf = (row: Group) =>
  row.delivered + row.failed < FEW_VISITS ? 2 : (attemptSuccess(row) ?? 2);
const ORDER: Record<CouriersReportQuery["sort"], (a: Group, b: Group) => number> = {
  delivered: (a, b) => b.delivered - a.delivered,
  success: (a, b) => successOf(a) - successOf(b) || b.failed - a.failed,
  failed: (a, b) => b.failed - a.failed,
  differences: (a, b) => (b.differences ?? 0) - (a.differences ?? 0) || b.delivered - a.delivered,
};

/** شروط قراءة إقفالات النقد في القاعدة نفسها. من لا يراها لا يُقال له إنها صفر */
const seesCash = (actor: Actor) =>
  can(actor, "couriers.supervise") || can(actor, "cash.receive") || can(actor, "money.read");

const visited = (actor: Actor, query: CouriersReportQuery) =>
  and(
    sql`${courierVisits.day} between ${query.from} and ${query.to}`,
    inPlace(actor, courierVisits.branchId, query),
    query.courierId ? eq(courierVisits.courierId, query.courierId) : undefined,
    sql`${courierVisits.delivered} + ${courierVisits.failed} > 0`,
  );
const dayOf = (moment: PgColumn) => sql`(${moment} at time zone 'Asia/Baghdad')::date`;

async function groupsOf(tx: Tx, actor: Actor, query: CouriersReportQuery): Promise<Group[]> {
  const key = query.by === "day" ? courierVisits.day : courierVisits.courierId;
  const { rows } = await tx.execute<Omit<Group, "differences"> & Record<string, unknown>>(
    sql`select ${key}::text as key, sum(${courierVisits.delivered})::int as delivered,
        sum(${courierVisits.failed})::int as failed
      from ${courierVisits} where ${visited(actor, query)} group by ${key} order by ${key}`,
  );
  if (!seesCash(actor)) return rows.map((row) => ({ ...row, differences: null }));
  const closed = query.by === "day" ? dayOf(cashClosings.closedAt) : cashClosings.courierId;
  const { rows: differences } = await tx.execute<{ key: string; n: number }>(
    sql`select ${closed}::text as key, count(*)::int as n from ${cashClosings}
      where ${and(
        sql`${cashClosings.counted} <> ${cashClosings.owed} - ${cashClosings.commission}`,
        ...onDays(cashClosings.closedAt, query.from, query.to),
        inPlace(actor, cashClosings.branchId, query),
        query.courierId ? eq(cashClosings.courierId, query.courierId) : undefined,
      )} group by ${closed}`,
  );
  const known = new Map(differences.map((row) => [row.key, row.n]));
  return rows.map((row) => ({ ...row, differences: known.get(row.key) ?? 0 }));
}

/** كم مندوباً عمل كل يوم */
async function crewOf(tx: Tx, actor: Actor, query: CouriersReportQuery): Promise<Work> {
  const { rows } = await tx.execute<{ day: string; n: number }>(
    sql`select ${courierVisits.day}::text as day,
        count(distinct ${courierVisits.courierId})::int as n
      from ${courierVisits} where ${visited(actor, query)} group by ${courierVisits.day}`,
  );
  return new Map(rows.map(({ day, n }) => [day, { worked: n, days: [] }]));
}
type Work = Map<string, Pick<Row, "worked" | "days">>;

async function daysOf(
  tx: Tx,
  actor: Actor,
  query: CouriersReportQuery,
  keys: string[],
): Promise<Work> {
  const { rows } = await tx.execute<{ key: string; day: string; n: number }>(
    sql`select ${courierVisits.courierId}::text as key, ${courierVisits.day}::text as day,
        sum(${courierVisits.delivered})::int as n
      from ${courierVisits}
      where ${and(visited(actor, query), among(courierVisits.courierId, keys))}
      group by ${courierVisits.courierId}, ${courierVisits.day}`,
  );
  const perDay = new Map<string, Map<string, number>>(keys.map((key) => [key, new Map()]));
  for (const { key, day, n } of rows) perDay.get(key)?.set(day, n);
  const length = (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000 + 1;
  const all = Array.from({ length }, (_, n) => addDays(query.from, n));
  return new Map(
    [...perDay].map(([key, days]) => [
      key,
      { worked: days.size, days: all.map((day) => days.get(day) ?? 0) },
    ]),
  );
}

const among = (column: PgColumn, keys: string[]): SQL =>
  sql`${column} = any (${sql.param(keys)}::uuid[])`;

/** من خروجها معه إلى تسليمها. الشحنة التي بقيت معه يومين تُحسب بيوميها */
async function hoursOf(
  tx: Tx,
  actor: Actor,
  query: CouriersReportQuery,
  keys: string[],
): Promise<Map<string, NonNullable<Row["hours"]>>> {
  const facts = shipmentFacts;
  const key: Record<CouriersBy, SQL> = {
    day: dayOf(facts.statusChangedAt),
    courier: sql`${facts.courierId}`,
  };
  const { rows } = await tx.execute<{ key: string; value: number; sample: number }>(
    sql`select ${key[query.by]}::text as key, count(*)::int as sample,
        percentile_cont(0.5) within group
          (order by extract(epoch from ${facts.statusChangedAt} - ${facts.wentOutAt}) / 3600)
          as value
      from ${facts} where ${and(
        factsInScope(actor),
        sql`${facts.status} in ('delivered', 'partially_delivered')`,
        ...onDays(facts.statusChangedAt, query.from, query.to),
        isNotNull(facts.wentOutAt),
        isNotNull(facts.courierId),
        inPlace(actor, facts.currentBranchId, query),
        query.by === "courier" ? among(facts.courierId, keys) : undefined,
        query.courierId ? eq(facts.courierId, query.courierId) : undefined,
      )} group by ${key[query.by]}`,
  );
  return new Map(rows.map(({ key, ...hours }) => [key, hours]));
}
