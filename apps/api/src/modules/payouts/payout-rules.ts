/**
 * من يفعل ماذا بالدفعة. لا يوافق من أعدّها أو راجعها، ولا يخرج المال من وافق عليها، وفوق الحد توافق
 * جهة أعلى من الفرع أيضاً
 */
import { can, type PayoutAction } from "@dahab/shared";
import type { payouts } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";

export type PayoutRow = typeof payouts.$inferSelect;

export const isAboveLimit = ({ amount }: PayoutRow, limit: number): boolean => amount > limit;

function canApprove(actor: Actor, row: PayoutRow, limit: number): boolean {
  const others = [row.preparedBy, row.reviewedBy, row.firstApprovedBy];
  if (others.includes(actor.id)) return false;
  if (!isAboveLimit(row, limit)) return can(actor, "payouts.approve");
  if (!can(actor, "payouts.approve_large")) return false;
  return row.firstApprovedBy === null || actor.scope !== "branch";
}

/** ما يبقى ممكناً وهي تنتظر صاحب الحساب */
const WHILE_PAUSED: readonly PayoutAction[] = ["reject", "cancel"];

export function actionsFor(actor: Actor, row: PayoutRow, limit: number): PayoutAction[] {
  const prepares = can(actor, "payouts.prepare");
  const pays = prepares && can(actor, "cash.receive");
  const approves = can(actor, "payouts.approve") || can(actor, "payouts.approve_large");
  const approved = [row.firstApprovedBy, row.approvedBy].includes(actor.id);
  const allowed: [PayoutAction, boolean][] = {
    requested: [
      ["review", prepares],
      ["reject", prepares || approves],
      ["cancel", actor.id === row.preparedBy],
    ],
    reviewed: [
      ["approve", canApprove(actor, row, limit)],
      ["reject", approves],
      ["cancel", actor.id === row.preparedBy],
    ],
    approved: [
      ["hand_over", pays && !approved && row.method === "at_branch"],
      ["send", pays && !approved && row.method === "sent"],
      ["cancel", prepares || approves],
    ],
    // من أخرج المال لا يؤكد وصوله، ومن حمله لا يكتب أنه أعاده
    out: [
      ["confirm", (prepares || approves) && actor.id !== row.paidBy && actor.id !== row.carrierId],
      ["bring_back", pays && actor.id !== row.carrierId],
    ],
    paid: [],
    rejected: [],
    cancelled: [],
  }[row.status] as [PayoutAction, boolean][];
  return allowed
    .filter(([action, isAllowed]) => isAllowed && (!row.ownerBy || WHILE_PAUSED.includes(action)))
    .map(([action]) => action);
}
