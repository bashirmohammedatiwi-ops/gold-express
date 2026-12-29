/** «أداء الموظفين»: ما أدخله كل موظف، واتصالاته، وتذاكره، وكم انتظر من سأله حتى أول رد منه */
import { REPORT_ROWS, type StaffReport, type StaffReportQuery } from "@dahab/shared";
import { and, isNotNull, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { followUpCalls, tickets } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { factsInScope } from "./cohort.ts";
import { ENTRIES, entriesOf } from "./entry-sums.ts";
import { peopleNamed } from "./people-names.ts";
import { inPlace } from "./report-places.ts";

type Counts = StaffReport["total"];
type Row = Counts & { key: string };
/** صف المجموع. لا يجمع مما تحته: الشحنة قد يتصل بشأنها اثنان، والوسيط لا يُجمع */
const ALL = "";
const NOTHING: Counts = {
  ...{ entered: 0, calls: 0, called: 0, closed: 0 },
  firstAnswer: { value: null, sample: 0 },
};

export const staffReport = (
  db: Db,
  actor: Actor,
  query: StaffReportQuery,
  size = REPORT_ROWS,
): Promise<StaffReport> =>
  db.asActor(actor, async (tx) => {
    const people = new Map<string, Row>();
    const add = (key: string, counts: Partial<Counts>) =>
      people.set(key, { ...(people.get(key) ?? { ...NOTHING, key }), ...counts });
    for (const { key, n } of await enteredBy(tx, actor, query)) add(key, { entered: n });
    for (const { key, ...calls } of await callsBy(tx, actor, query)) add(key, calls);
    for (const { key, n } of await closedBy(tx, actor, query)) add(key, { closed: n });
    for (const { key, ...firstAnswer } of await answersBy(tx, actor, query)) {
      add(key, { firstAnswer });
    }
    const { key: _all, ...total } = people.get(ALL) ?? { ...NOTHING, key: ALL };
    people.delete(ALL);
    const rows = [...people.values()].sort(ORDER[query.sort]);
    const shown = rows.slice((query.page - 1) * size, query.page * size);
    const names = await peopleNamed(
      tx,
      shown.map(({ key }) => key),
    );
    return {
      items: shown.map((row) => ({
        ...row,
        name: names.get(row.key)?.name ?? "غير معروف",
        note: names.get(row.key)?.branch ?? null,
      })),
      total,
      rows: rows.length,
    };
  });

/** ردّان أو ثلاثة لا يضعان أحداً على رأس «الأبطأ» */
const FEW_ANSWERS = 5;
const waitOf = ({ firstAnswer: { value, sample } }: Row) =>
  sample < FEW_ANSWERS ? -1 : (value ?? -1);
const ORDER: Record<StaffReportQuery["sort"], (a: Row, b: Row) => number> = {
  entered: (a, b) => b.entered - a.entered || b.calls - a.calls,
  calls: (a, b) => b.calls - a.calls || b.entered - a.entered,
  closed: (a, b) => b.closed - a.closed || b.calls - a.calls,
  slowest: (a, b) => waitOf(b) - waitOf(a),
};

async function enteredBy(tx: Tx, actor: Actor, query: StaffReportQuery) {
  // من لا يرى الشحنات تعطيه القاعدة صفراً، فيُرفض
  factsInScope(actor);
  const { rows } = await tx.execute<{ key: string; n: number }>(
    sql`select coalesce(${ENTRIES.userId}::text, ${ALL}) as key, coalesce(sum(${ENTRIES.count}), 0)::int as n
      from ${await entriesOf(tx, {
        ...{ from: query.from, to: query.to, needs: { user: true, merchant: false } },
        where: ({ userId, branchId }) => and(isNotNull(userId), inPlace(actor, branchId, query)),
      })} group by rollup (${ENTRIES.userId})`,
  );
  return rows;
}

async function callsBy(tx: Tx, actor: Actor, query: StaffReportQuery) {
  const { rows } = await tx.execute<{ key: string; calls: number; called: number }>(
    sql`select coalesce(${followUpCalls.actorId}::text, ${ALL}) as key, count(*)::int as calls,
        count(distinct ${followUpCalls.shipmentId})::int as called
      from ${followUpCalls} where ${and(
        inPlace(actor, followUpCalls.branchId, query),
        ...onDays(followUpCalls.at, query.from, query.to),
      )} group by rollup (${followUpCalls.actorId})`,
  );
  return rows;
}

async function closedBy(tx: Tx, actor: Actor, query: StaffReportQuery) {
  const { rows } = await tx.execute<{ key: string; n: number }>(
    sql`select coalesce(${tickets.ownerId}::text, ${ALL}) as key, count(*)::int as n
      from ${tickets} where ${and(
        isNotNull(tickets.ownerId),
        inPlace(actor, tickets.branchId, query),
        ...onDays(tickets.closedAt, query.from, query.to),
      )} group by rollup (${tickets.ownerId})`,
  );
  return rows;
}

/** أول رد على التذكرة لمن كتبه، ولو صارت بعده بيد غيره */
async function answersBy(tx: Tx, actor: Actor, query: StaffReportQuery) {
  const { rows } = await tx.execute<{ key: string; value: number; sample: number }>(
    sql`select coalesce(${tickets.repliedBy}::text, ${ALL}) as key, count(*)::int as sample,
        ${MEDIAN_WAIT} as value
      from ${tickets} where ${and(
        isNotNull(tickets.repliedBy),
        inPlace(actor, tickets.branchId, query),
        ...onDays(tickets.repliedAt, query.from, query.to),
      )} group by rollup (${tickets.repliedBy})`,
  );
  return rows;
}
/** بالدقائق، والليل والعطلة محسوبان: من ينتظر لا يعرف دوامنا */
export const MEDIAN_WAIT = sql`percentile_cont(0.5) within group
  (order by extract(epoch from ${tickets.repliedAt} - ${tickets.openedAt}) / 60)`;
