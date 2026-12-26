/**
 * وافق التاجر والمندوب بلا إنترنت: يتصل بالفرع، ويقرأ له الموظف رمزاً يفحصه هاتفه وحده.
 * الرمز يُحسب من الشحنة والمبلغ وما يرجع ومن بيده الشحنة، فلا يصلح لغيرها ولا يحتاج حفظاً.
 * الهاتف يفحصه حتى لا يخطئ المندوب، والحكم للموافقة المسجلة هنا عندما تصل نتيجته.
 */
import { type AmountKind, APPROVAL_CODE_DIGITS, approvalText } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { fingerprint } from "../../lib/crypto.ts";
import { AppError } from "../../lib/errors.ts";
import { answerForHolder, openChangesOf } from "../changes/change-file.ts";
import { lockShipment, recordEvent, type ShipmentRow } from "../shipments/shipment-row.ts";
import { type AmountRow, lastAmountOf } from "./amount-file.ts";

/** من يتصل به المندوب */
export const GIVES_APPROVAL_CODE = ["shipments.follow_up", "couriers.supervise"] as const;

/** ما يحمله هاتف المندوب ليفحص رموزه هو */
export const approvalKeyOf = (courierId: string, secret: Buffer): string =>
  fingerprint(`offline-approval:${courierId}`, secret);

export function approvalCode(
  key: string,
  number: string,
  approved: { kind: AmountKind; after: number; backPieces: number | null },
): string {
  const print = fingerprint(approvalText(number, approved), Buffer.from(key));
  const drawn = Buffer.from(print, "base64url").readUInt32BE();
  return String(drawn % 10 ** APPROVAL_CODE_DIGITS).padStart(APPROVAL_CODE_DIGITS, "0");
}

/** آخر ما وافق عليه التاجر وما زال مبلغها، وهي بيد مندوب */
export async function approvedWithCourier(tx: Tx, row: ShipmentRow): Promise<AmountRow | null> {
  const last = await lastAmountOf(tx, row.id);
  const isStanding = last?.status === "approved" && last.after === row.codAmount;
  return isStanding && row.status === "out_for_delivery" ? last : null;
}

export async function issueApprovalCode(
  tx: Tx,
  actor: Actor,
  number: string,
  secret: Buffer,
): Promise<{ code: string }> {
  const row = await lockShipment(tx, actor, number);
  const approved = await approvedWithCourier(tx, row);
  if (!approved || row.holderUserId === null) {
    throw new AppError(
      409,
      "not_approved",
      "لا موافقة من التاجر على مبلغها الآن، أو ليست مع مندوب",
    );
  }
  await recordEvent(tx, row, {
    type: "approval_code",
    actorId: actor.id,
    actorName: actor.fullName,
    branchId: actor.branchId ?? row.currentBranchId,
  });
  return { code: approvalCode(approvalKeyOf(row.holderUserId, secret), number, approved) };
}

/**
 * سمع الموافقة بالهاتف قبل أن يسلّم، فلا يُقال إنه لم يعلم بها. يرجع متى علم،
 * أو null لرمز لا يطابق ما وافق عليه التاجر، فيُحكم على النتيجة كأنها بلا رمز.
 */
export async function heardApproval(
  tx: Tx,
  courier: Actor,
  row: ShipmentRow,
  code: string,
  secret: Buffer,
): Promise<Date | null> {
  const approved = await approvedWithCourier(tx, row);
  if (!approved?.answeredAt) return null;
  if (approvalCode(approvalKeyOf(courier.id, secret), row.number, approved) !== code) return null;
  for (const change of await openChangesOf(tx, row.id)) {
    if (change.kind === "amount") await answerForHolder(tx, change.id, courier);
  }
  return approved.answeredAt;
}
