/** في أي مرحلة تقف كل شحنة لم تنته. الشرط نفسه في الخريطة وفي القائمة، فيفتح كل رقم شحناته */
import type { WorkStage } from "@dahab/shared";
import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

type Standing = Record<
  | "status"
  | "direction"
  | "holderType"
  | "attemptFailedAt"
  | "originBranchId"
  | "destinationBranchId"
  | "currentBranchId",
  AnyPgColumn
>;

/** للمفتوحة وحدها. أول شرط يصح هو مرحلتها، وترتيبها ترتيب turnOf */
export function stageOf(s: Standing): SQL<WorkStage> {
  const isReturn = sql`${s.direction} = 'return'`;
  const either = (forward: WorkStage, back: WorkStage) =>
    sql`case when ${isReturn} then ${sql.raw(`'${back}'`)} else ${sql.raw(`'${forward}'`)} end`;
  const last = sql`case when ${isReturn} then ${s.originBranchId} else ${s.destinationBranchId} end`;
  return sql`case
    when ${s.destinationBranchId} is null then 'unplaced'
    when ${s.status} = 'new' then 'fresh'
    when ${s.status} = 'picked_up' then 'pickedUp'
    when ${s.status} = 'in_transit' then ${either("travelling", "returnTravelling")}
    when ${s.status} = 'out_for_delivery' and ${s.holderType} = 'carrier' then 'carrier'
    when ${s.status} = 'out_for_delivery' then ${either("out", "returnOut")}
    when ${s.currentBranchId} <> ${last} then ${either("sending", "returnSending")}
    when ${isReturn} then 'returnReady'
    when ${s.attemptFailedAt} is not null then 'failed'
    else 'ready' end`;
}
