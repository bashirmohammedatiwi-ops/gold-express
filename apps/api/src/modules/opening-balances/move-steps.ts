/** تصحيح أو إضافة بعد النقل: كل موافقة تُسجل، وآخرها تنفّذه في المعاملة نفسها */
import { officeCash, type WasPaid } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { openingMoves } from "../../db/schema/index.ts";
import type { Actor, RequestMeta, Signer } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import { AppError } from "../../lib/errors.ts";
import { lockBox, postEntry } from "../../lib/ledger.ts";
import type { Member } from "../../lib/member.ts";
import { openCase } from "../cases/case-file.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { isComplete, type Side } from "./move-rules.ts";
import { assertNumberIsFree, enterParcel } from "./old-parcel.ts";
import { correctDue, type MoveRow } from "./statement-store.ts";

/** موظف عندنا، أو صاحب الحساب من تطبيقه */
export type By = { name: string; signer: Signer } & ({ actor: Actor } | { member: Member });

const auditBy = (by: By, move: MoveRow) =>
  "actor" in by
    ? { actor: by.actor }
    : { actor: null, member: by.member, merchantId: move.merchantId ?? by.member.merchantId };

export async function logMove(
  tx: Tx,
  meta: RequestMeta,
  by: By,
  move: MoveRow,
  { action, note }: { action: AuditEvent["action"]; note?: string },
): Promise<void> {
  await writeAudit(tx, meta, {
    ...{ ...auditBy(by, move), action, branchId: move.branchId },
    entity: { id: move.id, label: move.oldNumber ?? move.reason },
    after: { amount: move.amount, reason: note ?? move.reason },
  });
}

async function save(
  tx: Tx,
  { id }: MoveRow,
  values: Partial<typeof openingMoves.$inferInsert>,
): Promise<MoveRow> {
  return onlyRow(
    await tx.update(openingMoves).set(values).where(eq(openingMoves.id, id)).returning(),
  );
}

const assertWaiting = ({ status }: MoveRow) => {
  if (status !== "waiting") throw new AppError(409, "move_ended", "انتهى هذا الطلب من قبل");
};

export async function agreeToMove(
  tx: Tx,
  move: MoveRow,
  by: By,
  meta: RequestMeta,
  /** وقّعها بدل موافقته من تطبيقه */
  paperId: number | null = null,
) {
  assertWaiting(move);
  const agreed = await save(tx, move, { merchantAt: new Date(), merchantByName: by.name, paperId });
  await logMove(tx, meta, by, move, {
    action: paperId === null ? "opening.move_approved" : "opening.paper_signed",
  });
  await finish(tx, agreed);
}

export async function approveMove(
  tx: Tx,
  move: MoveRow,
  { side, actor }: { side: Side; actor: Actor },
  meta: RequestMeta,
): Promise<void> {
  assertWaiting(move);
  const signed =
    side === "branch"
      ? { branchBy: actor.id, branchByName: actor.fullName }
      : { officeBy: actor.id, officeByName: actor.fullName };
  const approved = await save(tx, move, signed);
  const by = { actor, signer: actor, name: actor.fullName };
  await logMove(tx, meta, by, move, { action: "opening.move_approved" });
  await finish(tx, approved);
}

export async function turnDown(
  tx: Tx,
  move: MoveRow,
  by: By,
  reason: string,
  meta: RequestMeta,
): Promise<void> {
  assertWaiting(move);
  await save(tx, move, { status: "refused", refusedByName: by.name, refuseReason: reason });
  await logMove(tx, meta, by, move, { action: "opening.move_refused", note: reason });
  // نقص حقه بلا موافقته لا يُكتب. تنظر فيه الإدارة
  if (!("member" in by) || move.kind !== "correction") return;
  const { openingId, branchId, merchantId, amount } = move;
  await openCase(tx, {
    ...{ kind: "opening_objection", branchId, openingId, merchantId, value: Math.abs(amount) },
    actor: by.signer,
    note: `لم يوافق على تصحيح رصيده: ${move.reason}`,
  });
}

/** اكتملت الموافقات: يُكتب أثره، أو يبقى ينتظر */
async function finish(tx: Tx, move: MoveRow): Promise<void> {
  if (!isComplete(move)) return;
  const done = await run(tx, move);
  await save(tx, move, { ...done, status: "done", doneAt: new Date() });
}

const approverOf = ({ officeBy, officeByName }: MoveRow) => {
  if (officeBy === null || officeByName === null) throw new Error("a move ran with no approver");
  return { id: officeBy, fullName: officeByName };
};

async function run(tx: Tx, move: MoveRow): Promise<{ change: number; shipmentId?: number }> {
  switch (move.kind) {
    case "correction": {
      const { merchantId, branchId } = ownersOf(move);
      await lockMerchantMoney(tx, merchantId);
      const { amount, reason, id: documentId } = move;
      const about = { reason };
      return {
        change: await correctDue(tx, {
          ...{ branchId, merchantId, amount, about, documentId },
          actor: approverOf(move),
        }),
      };
    }
    case "shipment":
      return addParcel(tx, move);
    case "office":
      return { change: await moveOfficeCash(tx, move) };
    default:
      throw new Error(`move ${move.id} is written done, not run`);
  }
}

function ownersOf({ id, merchantId, branchId }: MoveRow) {
  if (merchantId === null || branchId === null) throw new Error(`move ${id} is about no merchant`);
  return { merchantId, branchId };
}

/** ما يُكتب في قضيتها إذا سُلّمت ولا يُعرف هل دُفعت */
const DOUBTS: Record<WasPaid, string | null> = {
  no: null,
  yes: null,
  unknown: "لم تكن في ملف النقل، ولا يوجد ما يثبت هل دُفع ثمنها للتاجر",
};

async function addParcel(tx: Tx, move: MoveRow) {
  const { details, openingId } = move;
  const { merchantId, branchId } = ownersOf(move);
  if (!details || !("shipment" in details) || openingId === null) {
    throw new Error(`move ${move.id} has no parcel`);
  }
  const { shipment } = details;
  await assertNumberIsFree(tx, shipment.oldNumber);
  const actor = approverOf(move);
  const row = await enterParcel(tx, actor, {
    ...{ ...shipment, merchantId, branchId, openingId },
    maybePaid: DOUBTS[shipment.wasPaid] && `${DOUBTS[shipment.wasPaid]}. ${shipment.evidence}`,
  });
  // وافق التاجر على أنه قبضها، فتلتقي بما يستحق عنها عند تسليمها
  const paid = shipment.wasPaid === "yes" ? shipment.fee - shipment.cash : 0;
  if (paid === 0) return { change: 0, shipmentId: row.id };
  const change = await correctDue(tx, {
    ...{ branchId, merchantId, amount: paid, about: { oldNumber: shipment.oldNumber } },
    ...{ waitsFor: "shipment", actor, documentId: move.id },
  });
  return { change, shipmentId: row.id };
}

async function moveOfficeCash(tx: Tx, move: MoveRow): Promise<number> {
  const { details, amount } = move;
  if (!details || !("account" in details)) throw new Error(`move ${move.id} has no box`);
  const { account, userId } = details;
  if (account === "cash_box" && userId === null) throw new Error(`move ${move.id} is no one's box`);
  if (userId !== null && amount < 0) {
    const inside = await lockBox(tx, { branchId: null, userId });
    if (inside + amount < 0) throw new AppError(409, "box_too_small", "النقد في الصندوق لا يكفي");
  }
  await postEntry(tx, {
    ...{ kind: "opening", at: new Date(), branchId: null, documentId: move.id },
    ...{ actor: approverOf(move), note: move.reason },
    lines: officeCash(
      account === "cash_box" && userId !== null
        ? { account, branchId: null, userId }
        : { account: "bank" },
      amount,
    ),
  });
  return amount;
}
