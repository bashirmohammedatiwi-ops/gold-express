/** «التجار المتوقفون»: آخر يوم أرسل فيه كل تاجر، وكم كان يرسل في الشهر الذي قبله */
import {
  addDays,
  dayOfText,
  type MerchantsReport,
  type MerchantsReportQuery,
  type MerchantsRow,
  REPORT_ROWS,
  SILENCES,
  SILENT_DAYS,
  type Silence,
  USUAL_ORDERS,
} from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchants, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchIdsOfRegion, merchantsInScope, shipmentsInScope } from "../../lib/scope.ts";
import { factsInScope } from "./cohort.ts";

type Row = Omit<MerchantsRow, "silence">;
const SILENCE_CODES = Object.keys(SILENCES) as Silence[];

export const merchantsReport = (
  db: Db,
  actor: Actor,
  { silence, page, regionId, branchId }: MerchantsReportQuery,
  size = REPORT_ROWS,
): Promise<MerchantsReport> =>
  db.asActor(actor, async (tx) => {
    // من لا يرى الشحنات يبدو له كل تاجر متوقفاً
    factsInScope(actor);
    const today = dayOfText("today");
    const his = and(eq(shipments.merchantId, merchants.id), shipmentsInScope(actor));
    // من الجدول نفسه لا من shipment_facts: آخر شحنة من فهرس التاجر سطر واحد، والمنظر يقرأها كلها
    const last = sql`(select ${day(shipments.createdAt)} as day from ${shipments}
      where ${his} order by ${shipments.createdAt} desc limit 1)`;
    const before = sql`(select count(*)::int as n from ${shipments} where ${his}
      and ${shipments.createdAt} >= ${startOf(sql`last.day - ${SILENT_DAYS.month - 1}::int`)}
      and ${shipments.createdAt} < ${startOf(sql`last.day + 1`)})`;
    const { rows } = await tx.execute<Row & Record<string, unknown>>(
      sql`select ${merchants.id} as id, ${merchants.name} as name, directory.name as "branchName",
          last.day::text as "lastDay", coalesce(before.n, 0) as before,
          ${today}::date - coalesce(last.day, ${day(merchants.createdAt)}) as days
        from ${merchants}
        join branch_directory directory on directory.id = ${merchants.branchId}
        left join lateral ${last} last on true
        left join lateral ${before} before on true
        where ${and(
          eq(merchants.isActive, true),
          merchantsInScope(actor),
          regionId ? sql`${merchants.branchId} in ${branchIdsOfRegion(regionId)}` : undefined,
          branchId ? eq(merchants.branchId, branchId) : undefined,
        )} and (last.day is null or last.day <= ${addDays(today, -SILENT_DAYS.soon)}::date)`,
    );
    const silent = rows.flatMap((row) => {
      const found = silenceOf(row);
      return found ? [{ ...row, silence: found }] : [];
    });
    const chosen = silent
      .filter((row) => row.silence === silence)
      .sort((a, b) => b.before - a.before || b.days - a.days);
    return {
      items: chosen.slice((page - 1) * size, page * size),
      counts: Object.fromEntries(
        SILENCE_CODES.map((code) => [code, silent.filter((row) => row.silence === code).length]),
      ) as Record<Silence, number>,
      rows: chosen.length,
    };
  });

/** null: لا يقلقنا. لم يمض على توقفه شهر، وكان قليل الإرسال أصلاً، أو حسابه جديد */
function silenceOf({ lastDay, days, before }: Row): Silence | null {
  if (lastDay === null) return days >= SILENT_DAYS.soon ? "never" : null;
  if (days >= SILENT_DAYS.quarter) return "quarter";
  if (days >= SILENT_DAYS.month) return "month";
  return before >= USUAL_ORDERS ? "soon" : null;
}

const day = (moment: SQL | typeof shipments.createdAt | typeof merchants.createdAt) =>
  sql`(${moment} at time zone 'Asia/Baghdad')::date`;
const startOf = (on: SQL) => sql`(${on})::timestamp at time zone 'Asia/Baghdad'`;
