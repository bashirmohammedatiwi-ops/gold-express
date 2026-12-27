/** ما يحق لكل مستخدم في هذه البضاعة الآن. من يقترح السعر ومن يقرر ومن يستلم النقد ثلاثة */
import { can, type GoodsStep, type Permission } from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import type { GoodsFile } from "./goods-file.ts";

/** من يفتح بضاعة الشركة، في نطاقه */
export const GOODS_READERS: [Permission, ...Permission[]] = [
  "compensations.propose",
  "compensations.approve",
  "shipments.store",
  "cash.receive",
  "money.read",
];

const isOffice = ({ scope }: Actor): boolean => scope === "company";

/** من وجدها أو فتح قضيتها أو كانت بعهدته، ومن اقترح أو وافق */
function mayJudge(actor: Actor, { row, decision, approvals, about }: GoodsFile): boolean {
  if (!isOffice(actor) || !can(actor, "compensations.approve")) return false;
  const barred = [row.keptBy, about.openedBy, about.heldById, decision?.proposedBy];
  return ![...barred, ...approvals.map(({ actorId }) => actorId)].includes(actor.id);
}

export function goodsStepsFor(actor: Actor, file: GoodsFile): GoodsStep[] {
  const { row, approvals } = file;
  const { status, heldAtId, lateCaseId, carrierId } = row;
  const isStored = status === "stored";
  // ما خرج من مخزننا أو صار لغيرنا لا يُنفذ فيه قرار، ولو بقي مفتوحاً
  const decision = isStored ? file.decision : null;
  const isApproved = decision?.status === "approved";
  const isWaiting = decision?.status === "waiting";
  const isDone = decision?.doneBy != null;
  const isHere = heldAtId !== null && actor.branchId === heldAtId;
  const judges = isWaiting && mayJudge(actor, file);
  const settles = isOffice(actor) && can(actor, "compensations.approve");
  const isLate = status === "awaited" && lateCaseId !== null;
  const decided = [decision?.proposedBy, ...approvals.map(({ actorId }) => actorId)];
  const steps: Record<GoodsStep, boolean> = {
    receive:
      (status === "awaited" || status === "lost") &&
      can(actor, "shipments.store") &&
      actor.branchId !== null,
    propose: isStored && decision === null && can(actor, "compensations.propose"),
    approve: judges,
    refuse: judges,
    cancel: (isWaiting && actor.id === decision?.proposedBy) || (isApproved && !isDone && settles),
    sell:
      isApproved &&
      decision.action === "sell" &&
      can(actor, "cash.receive") &&
      !decided.includes(actor.id),
    destroy:
      isApproved &&
      decision.action === "destroy" &&
      !isDone &&
      isHere &&
      (can(actor, "shipments.store") || can(actor, "compensations.propose")),
    witness:
      isApproved &&
      isDone &&
      !isHere &&
      actor.id !== decision.doneBy &&
      can(actor, "compensations.approve"),
    give_back:
      isStored &&
      !isApproved &&
      (can(actor, "compensations.approve") || can(actor, "cash.receive")),
    hand_over: status === "theirs" && isHere && can(actor, "shipments.store"),
    charge_carrier: isLate && carrierId !== null && settles,
    write_off: isLate && settles,
  };
  return (Object.keys(steps) as GoodsStep[]).filter((step) => steps[step]);
}
