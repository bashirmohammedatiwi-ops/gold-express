/** «مركز الاتصال»: اتصالات المتابعة بنتيجتها، وسرعة أول رد على تذاكر الدعم */
import {
  CALL_RESULT_CODES,
  CALL_RESULTS,
  type CallCounts,
  type CallResult,
  type CallsBy,
  type CallsReport,
  type CallsReportQuery,
  callResult,
  isReached,
  REPORT_ROWS,
} from "@dahab/shared";
import { and, inArray, type SQL, sql } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { followUpCalls, tickets } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { peopleNamed } from "./people-names.ts";
import { inPlace } from "./report-places.ts";
import { MEDIAN_WAIT } from "./staff.ts";

const LOCAL = sql`${followUpCalls.at} at time zone 'Asia/Baghdad'`;
const KEYS: Record<CallsBy, SQL> = {
  day: sql`(${LOCAL})::date`,
  hour: sql`extract(hour from ${LOCAL})::int`,
  who: sql`${followUpCalls.actorId}`,
  result: sql`${followUpCalls.result}`,
  branch: sql`${followUpCalls.branchId}`,
};
/** الأيام والساعات تُقرأ بترتيبها */
const IN_ORDER: readonly CallsBy[] = ["day", "hour"];
const resulting = (wanted: (code: CallResult) => boolean) =>
  sql`(count(*) filter (where ${inArray(followUpCalls.result, CALL_RESULT_CODES.filter(wanted))}))::int`;
const REACHED = resulting(isReached);
const DATES = resulting((code) => callResult(code).next === "date");
const RETURNS = resulting((code) => callResult(code).next === "return");

type Row = CallCounts & { key: string | null };

export const callsReport = (
  db: Db,
  actor: Actor,
  query: CallsReportQuery,
  size = REPORT_ROWS,
): Promise<CallsReport> =>
  db.asActor(actor, async (tx) => {
    const { by, page } = query;
    const key = KEYS[by];
    // المجموع من القاعدة: شحنة اتصل بشأنها اثنان شحنة واحدة فيه
    const { rows: all } = await tx.execute<Row & { isTotal: number } & Record<string, unknown>>(
      sql`select ${key}::text as key, grouping(${key}) as "isTotal", count(*)::int as calls,
          ${REACHED} as reached, ${DATES} as dates, ${RETURNS} as returns,
          count(distinct ${followUpCalls.shipmentId})::int as shipments
        from ${followUpCalls} where ${and(
          inPlace(actor, followUpCalls.branchId, query),
          ...onDays(followUpCalls.at, query.from, query.to),
        )} group by rollup (${key})`,
    );
    const isTotal = ({ isTotal }: { isTotal: number }) => isTotal === 1;
    const rows = all.filter((row) => !isTotal(row));
    rows.sort((a, b) =>
      IN_ORDER.includes(by) ? order(a.key).localeCompare(order(b.key)) : b.calls - a.calls,
    );
    const shown = IN_ORDER.includes(by) ? rows : rows.slice((page - 1) * size, page * size);
    const names = await namesOf(
      tx,
      by,
      shown.map((row) => row.key ?? ""),
    );
    const counts = ({ calls, reached, dates, returns, shipments }: CallCounts): CallCounts => ({
      ...{ calls, reached, dates, returns, shipments },
    });
    return {
      items: shown.map((row) => ({
        ...counts(row),
        key: row.key ?? "",
        name: names.get(row.key ?? "") ?? row.key ?? "",
      })),
      total: counts(onlyRow(all.filter(isTotal))),
      rows: rows.length,
      tickets: await ticketsOf(tx, actor, query),
    };
  });
const order = (key: string | null) => (key ?? "").padStart(10, "0");

async function namesOf(tx: Tx, by: CallsBy, keys: string[]): Promise<Map<string, string>> {
  switch (by) {
    case "who":
      return new Map([...(await peopleNamed(tx, keys))].map(([id, { name }]) => [id, name]));
    case "result":
      return new Map(CALL_RESULT_CODES.map((code) => [code, CALL_RESULTS[code].label]));
    case "branch": {
      const { rows } = await tx.execute<{ id: string; name: string }>(
        sql`select id::text as id, name from branch_directory
          where id::text = any (${sql.param(keys)}::text[])`,
      );
      return new Map(rows.map(({ id, name }) => [id, name]));
    }
    default:
      return new Map();
  }
}

async function ticketsOf(tx: Tx, actor: Actor, query: CallsReportQuery) {
  const { rows } = await tx.execute<{
    opened: number;
    answered: number;
    value: number | null;
  }>(
    sql`select count(*)::int as opened, count(${tickets.repliedAt})::int as answered,
        ${MEDIAN_WAIT} as value
      from ${tickets} where ${and(
        inPlace(actor, tickets.branchId, query),
        ...onDays(tickets.openedAt, query.from, query.to),
      )}`,
  );
  const { opened, answered, value } = onlyRow(rows);
  return { opened, answered, firstAnswer: { value, sample: answered } };
}
