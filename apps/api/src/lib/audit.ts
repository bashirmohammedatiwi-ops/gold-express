import type { AuditAction } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { elevated, type Tx } from "../db/client.ts";
import { auditLog } from "../db/schema/index.ts";
import type { Actor, RequestMeta } from "./actor.ts";
import type { CarrierUser } from "./carrier-user.ts";
import type { Member } from "./member.ts";

/** لما يفعله النظام وحده، بلا طلب من أحد */
export const NO_REQUEST: RequestMeta = { ip: "", userAgent: null };

export interface AuditEvent {
  actor: { id: string; fullName: string } | null;
  /** موظف تاجر فعل هذا، بدل actor */
  member?: Pick<Member, "id" | "fullName">;
  /** من بوابة شركة توصيل. يُكتب معه اسم شركته، فلا يُظن موظفاً عندنا */
  carrierUser?: Pick<CarrierUser, "fullName" | "carrierName">;
  /** الزبون من صفحة شحنته، ولا حساب له */
  customerName?: string;
  /** يظهر في سجل فريق هذا التاجر */
  merchantId?: number;
  action: AuditAction;
  entity?: { id: string | number; label: string };
  regionId?: number | null;
  branchId?: number | null;
  /** دخل تغطيته أو خرج منها. وما يفعله فيها تكتبه القاعدة تحتها وحدها */
  coverId?: number;
  /** يخص مديراً، فيُكتب للإدارة وحدها ولا يعرفه من سجل فرعه */
  isPrivate?: boolean;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/** يُستدعى داخل المعاملة نفسها، فلا يُحفظ تغيير بلا سجل ولا سجل بلا تغيير */
export async function writeAudit(tx: Tx, meta: RequestMeta, event: AuditEvent): Promise<void> {
  const values = {
    actorId: event.actor?.id ?? null,
    actorName: nameIn(event),
    memberId: event.member?.id ?? null,
    merchantId: event.merchantId ?? null,
    action: event.action,
    entityId: event.entity ? String(event.entity.id) : null,
    entityLabel: event.entity?.label ?? null,
    ...placeOf(event),
    before: event.before ?? null,
    after: event.after ?? null,
    ip: meta.ip,
    userAgent: meta.userAgent,
    ...(event.coverId && { coverId: event.coverId }),
  };
  const write = () => tx.insert(auditLog).values(values);
  await (event.isPrivate ? elevated(tx, write) : write());
}

const nameIn = ({ actor, member, carrierUser, customerName }: AuditEvent): string | null =>
  (actor ?? member)?.fullName ??
  (carrierUser ? `${carrierUser.fullName}، ${carrierUser.carrierName}` : (customerName ?? null));

/** قد يعمل الموظف على شحنة صارت خارج نطاقه، فيُكتب ما فعله في سجل فرعه أو إقليمه */
function placeOf({ isPrivate, branchId, regionId = null }: AuditEvent) {
  if (isPrivate || branchId == null) return { regionId, branchId: null };
  const mine = sql<number | null>`app_log_branch(${branchId})`;
  const region = sql<number | null>`case when ${mine} is null then app_region_id() end`;
  return { branchId: mine, regionId: regionId ?? region };
}

/** يبقي الحقول المتغيرة فقط. يرجع null إذا لم يتغير شيء */
export function changes(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): { before: Record<string, unknown>; after: Record<string, unknown> } | null {
  const keys = Object.keys(after).filter((key) => before[key] !== after[key]);
  if (keys.length === 0) return null;
  const pick = (from: Record<string, unknown>) =>
    Object.fromEntries(keys.map((key) => [key, from[key] ?? null]));
  return { before: pick(before), after: pick(after) };
}

/** حدث يخص صاحب الحساب نفسه */
export const aboutSelf = (actor: Actor) => ({
  actor,
  entity: { id: actor.id, label: actor.fullName },
  regionId: actor.regionId,
  branchId: actor.branchId,
  ...(actor.coverId && { coverId: actor.coverId }),
});
