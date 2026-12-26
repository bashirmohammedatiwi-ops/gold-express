/** من يوافق على تصحيح أو إضافة بعد النقل: مدير الفرع ثم الإدارة، وما ينقص حق التاجر يوافق عليه هو */
import { can, isLateCorrection, SYSTEM_PERMISSION } from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import type { MoveRow } from "./statement-store.ts";

export type Side = "branch" | "office";

/** openedAt متى فُتح الفرع. null لما يخص الإدارة وحدها */
export function sideOf(actor: Actor, move: MoveRow, openedAt: Date | null): Side | null {
  if (move.status !== "waiting" || move.preparedBy === actor.id) return null;
  if (move.kind !== "office" && move.branchBy === null) {
    return can(actor, "openings.sign") && actor.branchId === move.branchId ? "branch" : null;
  }
  if (move.officeBy !== null || move.branchBy === actor.id) return null;
  if (actor.scope !== "company" || !can(actor, "openings.approve")) return null;
  const isLate = openedAt !== null && isLateCorrection(openedAt, new Date());
  return isLate && !can(actor, SYSTEM_PERMISSION) ? null : "office";
}

export const mayRefuse = (actor: Actor, move: MoveRow, openedAt: Date | null): boolean =>
  move.status === "waiting" &&
  (move.preparedBy === actor.id || sideOf(actor, move, openedAt) !== null);

export const waitsForMerchant = (move: MoveRow): boolean =>
  move.status === "waiting" && move.needsMerchant && move.merchantAt === null;

/** ورقته يسجّلها غير من حضّر الطلب. ومن رفع الملفات يُرفض عند التسجيل */
export const maySign = (actor: Actor, move: MoveRow): boolean =>
  waitsForMerchant(move) &&
  move.preparedBy !== actor.id &&
  (can(actor, "openings.prepare") || can(actor, "openings.sign"));

export const isComplete = (move: MoveRow): boolean =>
  move.officeBy !== null &&
  (move.kind === "office" || move.branchBy !== null) &&
  (!move.needsMerchant || move.merchantAt !== null);
