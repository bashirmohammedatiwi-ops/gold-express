/** من يفعل ماذا بنقد يُنقل. لا يعدّ أحد عن الطرفين، ولا يشهد من يعدّ أو يحمل، ولا يستلم من أمر به لغيره */
import { can, type TransferAction } from "@dahab/shared";
import type { cashTransfers } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";

export type TransferRow = typeof cashTransfers.$inferSelect;

/** ما حدث في النقل حتى الآن، بلا مبالغ */
export interface Progress {
  receiveCounts: number;
  witnesses: readonly { id: string; confirmedAt: string | null }[];
}

/** عدّ واحد عند المستلم، ثم إعادة واحدة. بعدها يشهد غيره على الفرق */
const RECEIVER_COUNTS = 2;

const isAtHq = ({ scope }: Actor) => scope === "company";
const isInBranch = (actor: Actor, { branchId }: TransferRow) => actor.branchId === branchId;

const isSendingSide = (actor: Actor, row: TransferRow): boolean => {
  if (row.senderId) return actor.id === row.senderId;
  return row.kind === "fund" ? isAtHq(actor) : isInBranch(actor, row);
};
const isAtReceivingPlace = (actor: Actor, row: TransferRow): boolean =>
  row.kind === "remit" ? isAtHq(actor) : isInBranch(actor, row);
/** أرسله أو حمله، أو أمر بأن يُرسل إلى فرع. التوريد تأمر به الإدارة لصندوقها، فلا يمنعها */
const handledBefore = ({ id }: Actor, { kind, senderId, carrierId, approvedBy }: TransferRow) =>
  id === senderId || id === carrierId || (kind === "fund" && id === approvedBy);
const mayReceive = (actor: Actor, row: TransferRow): boolean => {
  if (!can(actor, "cash.receive") || handledBefore(actor, row)) return false;
  return row.receiverId ? actor.id === row.receiverId : isAtReceivingPlace(actor, row);
};

/** سيعدّ هذا النقد ولم يعدّه بعد، فلا يرى كم أُرسل */
export const isBlind = (actor: Actor, row: TransferRow, receiveCounts: number): boolean =>
  row.status === "sent" && receiveCounts === 0 && mayReceive(actor, row);

/** يأمر بالتمويل أهل الإدارة وحدهم، وبالتوريد مدير الفرع أو من فوقه */
export const mayApprove = (actor: Actor, { kind }: Pick<TransferRow, "kind">): boolean =>
  can(actor, "cash.approve") && (kind !== "fund" || isAtHq(actor));

export function transferActions(
  actor: Actor,
  row: TransferRow,
  { receiveCounts, witnesses }: Progress,
): TransferAction[] {
  const sends = can(actor, "cash.receive") && isSendingSide(actor, row);
  const isPacked = row.seal !== null && witnesses.every(({ confirmedAt }) => confirmedAt);
  const hasWitnessed = witnesses.some(({ id }) => id === actor.id);
  const cancels: [TransferAction, boolean] = ["cancel", sends || mayApprove(actor, row)];
  const allowed: Record<TransferRow["status"], [TransferAction, boolean][]> = {
    approved: [["count", sends && actor.id !== row.approvedBy], cancels],
    counted: [
      ["count", sends],
      ["pack", sends && row.kind !== "handover"],
      ["witness", witnesses.some(({ id, confirmedAt }) => id === actor.id && !confirmedAt)],
      ["send", sends && (row.kind === "handover" || isPacked)],
      cancels,
    ],
    sent: [
      // من شهد على خروجه يعرف مبلغه، فلا يعدّه
      ["receive", mayReceive(actor, row) && !hasWitnessed && receiveCounts < RECEIVER_COUNTS],
      ["accept", receiveCounts > 0 && mayAccept(actor, row)],
    ],
    received: [],
    cancelled: [],
  };
  return allowed[row.status].filter(([, isAllowed]) => isAllowed).map(([action]) => action);
}

/** يشهد على فرق الاستلام موظف آخر في المكان نفسه */
const mayAccept = (actor: Actor, row: TransferRow): boolean =>
  (can(actor, "couriers.witness") || can(actor, "cash.approve")) &&
  isAtReceivingPlace(actor, row) &&
  actor.id !== row.receiverId &&
  !handledBefore(actor, row);
