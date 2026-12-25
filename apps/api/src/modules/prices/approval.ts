/** من يوافق على سعر يخص تاجراً، اتفاقاً كان أو قائمة: شخص غير من أعدّه */
import { can } from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";

interface Prepared {
  preparedBy: string;
  merchantBranchId: number;
  /** فيه سعر أقل من المسموح أو وجهة بلا حد */
  needsCompany: boolean;
}

export const managesPricesOf = (actor: Actor, merchantBranchId: number): boolean =>
  can(actor, "prices.write") ||
  (can(actor, "agreements.approve") && actor.branchId === merchantBranchId);

export function decisionRights(actor: Actor, prepared: Prepared) {
  const isMine = actor.id === prepared.preparedBy;
  const manages = managesPricesOf(actor, prepared.merchantBranchId);
  return {
    approve: !isMine && manages && (can(actor, "prices.write") || !prepared.needsCompany),
    // ومن أعدّه يستطيع سحبه
    reject: isMine || manages,
  };
}

/** طلب داخل الإدارة العامة. من أعدّه يستطيع سحبه، ولا يوافق عليه. يرجع ما يُحفظ فيه */
export function decisionOn(
  actor: Actor,
  request: { status: string; preparedBy: string },
  { approve, note }: { approve: boolean; note: string | null },
) {
  if (request.status !== "pending") throw new AppError(409, "already_decided", "بُتّ في هذا الطلب");
  if (approve && request.preparedBy === actor.id) throw forbidden("يوافق عليه شخص غير من طلبه");
  if (!approve && note === null) throw invalidField("note", "اكتب سبب الرفض");
  return {
    status: approve ? ("approved" as const) : ("rejected" as const),
    decidedBy: actor.id,
    decidedAt: new Date(),
    decisionNote: note,
  };
}
