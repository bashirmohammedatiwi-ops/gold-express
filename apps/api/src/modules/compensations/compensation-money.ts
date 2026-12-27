/** دخول مبلغ التعويض مستحق التاجر، وخروجه منه إذا عادت البضاعة */
import {
  type Box,
  compensationLines,
  compensationReturnedLines,
  isFeeReason,
  reversed,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDues, shipments } from "../../db/schema/index.ts";
import { postEntry } from "../../lib/ledger.ts";
import { lockCase, type Who } from "../cases/case-file.ts";
import { relieve } from "../charges/charge-debt.ts";
import { followPaid } from "../company-goods/goods-sources.ts";
import { payeeOf, recountOpenPayout } from "../payouts/dues.ts";
import { saveCompensation } from "./compensation-file.ts";
import type { CompensationRow } from "./compensation-rules.ts";

/**
 * يدخل المبلغ مستحق التاجر جاهزاً لدفعته القادمة (ت1، أو ت5 للأجرة).
 * إذا دُفع بعضه قبل اعتراضه يدخل الفرق وحده. من يناديها أقفل مال التاجر.
 */
export async function payOut(tx: Tx, row: CompensationRow, actor: Who): Promise<CompensationRow> {
  if (row.amount === null) throw new Error(`compensation ${row.id} has no amount to pay`);
  const rest = row.amount - row.paidAmount;
  if (rest > 0) await move(tx, row, rest, actor);
  const paid = await saveCompensation(tx, row.id, {
    status: "paid",
    paidAmount: row.amount,
    paidAt: row.paidAt ?? new Date(),
  });
  await followPaid(tx, paid, await lockCase(tx, paid.caseId));
  return paid;
}

/** وُجدت واسترجعها التاجر، فيعيد ما دُفع له (ت6): نقداً في صندوق، أو من مستحقه. وما لم يُدفع بعد يُلغى */
export async function takeBack(
  tx: Tx,
  row: CompensationRow,
  actor: Who,
  box: Box | null = null,
): Promise<void> {
  const endedAt = new Date();
  if (row.paidAmount === 0) {
    await saveCompensation(tx, row.id, { status: "rejected", endedAt });
    return;
  }
  if (box) await takeCash(tx, row, box, actor);
  else await move(tx, row, -row.paidAmount, actor);
  await relieveCharged(tx, row, actor);
  await recountOpenPayout(tx, row.merchantId);
  await saveCompensation(tx, row.id, { status: "taken_back", endedAt });
}

/** عادت البضاعة، فيسقط ما تحمّله موظف عنها. أجرة أُعيدت في القضية نفسها لا تغيّره */
async function relieveCharged(tx: Tx, row: CompensationRow, actor: Who): Promise<void> {
  if (isFeeReason(row.reason)) return;
  await relieve(tx, row.caseId, row.paidAmount, actor, "وُجدت الشحنة وعادت إلى تاجرها");
}

const takeCash = (tx: Tx, row: CompensationRow, box: Box, actor: Who): Promise<void> =>
  postEntry(tx, {
    ...{ kind: "compensation_returned", at: new Date(), branchId: row.branchId, actor },
    lines: compensationReturnedLines({ box }, row.branchId, row.paidAmount),
    ...{ shipmentId: row.shipmentId, documentId: row.id, note: row.note },
  });

async function move(tx: Tx, row: CompensationRow, amount: number, actor: Who): Promise<void> {
  const at = new Date();
  const forFee = isFeeReason(row.reason);
  const branchId = forFee ? await feeBranchOf(tx, row) : row.branchId;
  const lines = compensationLines(branchId, row.merchantId, Math.abs(amount), forFee);
  const kind = amount < 0 ? "compensation_returned" : forFee ? "fee_refund" : "compensation";
  await postEntry(tx, {
    kind,
    at,
    branchId,
    actor,
    lines: amount < 0 ? reversed(lines) : lines,
    shipmentId: row.shipmentId,
    documentId: row.id,
    note: row.note,
  });
  const { merchantId, shipmentId } = row;
  await addReadyDue(tx, { kind, at, amount, merchantId, shipmentId, branchId });
}

type NewDue = Pick<
  typeof merchantDues.$inferInsert,
  "kind" | "amount" | "merchantId" | "shipmentId" | "branchId"
> & { at: Date };
/** سطر في حساب التاجر جاهز لدفعته القادمة. السالب ما أعاده */
export const addReadyDue = (tx: Tx, due: NewDue) =>
  elevated(tx, () =>
    tx.insert(merchantDues).values({ ...due, cashAt: due.at, payeeId: payeeOf(due.merchantId) }),
  );

/** الأجرة إيراد الفرع الذي سلّمها، فيُنقص منه */
const feeBranchOf = async (tx: Tx, { shipmentId }: CompensationRow): Promise<number> =>
  onlyRow(
    await elevated(tx, () =>
      tx
        .select({ branchId: shipments.currentBranchId })
        .from(shipments)
        .where(eq(shipments.id, shipmentId)),
    ),
  ).branchId;
