/** من يوافق على سعر يخص تاجراً، اتفاقاً كان أو قائمة: شخص غير من أعدّه */
import { can } from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";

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
