/** تغيّر المبلغ والمندوب بلا إنترنت، فقبض القديم. الحكم لوقت التغيير ووقت التسليم */
import { extraCollectedLines, formatMoney } from "@dahab/shared";
import { and, desc, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { amountRequests, shipmentChanges } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import { saveChange } from "../changes/change-file.ts";
import type { ChangeWriter } from "../changes/change-writer.ts";
import { whoOwes } from "../courier-days/main-courier.ts";
import { holderOf } from "../money/shipment-money.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { type AmountRow, endAmount } from "./amount-file.ts";
import { dropAgreements } from "./comes-back.ts";

interface Collected {
  amount: number;
  happenedAt: Date;
  /** ساعة آخر قائمة كانت في هاتفه */
  knownAt: Date;
}

/**
 * يُنادى قبل التسليم، والشحنة مقفلة. يرجعها بمبلغها الصحيح، ومعه ما زاد عند المندوب،
 * واتفاق سقط لأنه قال إنه لم يعلم به.
 * سلّم قبل التغيير: يعود المبلغ كما كان. سلّم بعده: حق التاجر على الجديد، والزيادة للزبون.
 */
export async function settleCollected(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  { amount, happenedAt, knownAt }: Collected,
  changes: ChangeWriter,
): Promise<{ row: ShipmentRow; extra: number; unheard: AmountRow | null }> {
  const unheard = await dropAgreements(tx, row.id, knownAt);
  if (amount === row.codAmount) return { row, extra: 0, unheard };
  const change = await lastAmountChange(tx, row.id);
  if (!change || Number(change.before) !== amount) throw differs();
  // وُوفق أن يأخذ الزبون قسماً، ولم يصل ذلك المندوب فسلّمها كلها: لا زيادة عنده لأحد
  if (change.askedAt <= happenedAt && !unheard) {
    if (amount < row.codAmount) throw differs();
    return { row, extra: amount - row.codAmount, unheard };
  }
  const before = await changes.write(tx, { actor }, row, {
    kind: "amount",
    value: String(amount),
    note: "سُلّمت بالمبلغ القديم قبل أن يتغير",
  });
  await saveChange(tx, change.id, {
    status: "kept_old",
    dueAt: null,
    answeredAt: new Date(),
    answeredBy: actor.id,
    answeredByName: actor.fullName,
  });
  await dropApproval(tx, row, change.askedAt);
  return { row: before, extra: 0, unheard };
}

/** بعد التسليم. الأمانة لا تبقى بلا قضية تنتهي بإعادتها للزبون */
export async function keepExtra(
  tx: Tx,
  courier: Actor,
  row: ShipmentRow,
  extra: number,
): Promise<void> {
  if (extra === 0) return;
  const branchId = row.currentBranchId;
  const owes = await holderOf(tx, await whoOwes(tx, courier.id));
  await postEntry(tx, {
    kind: "collected_extra",
    at: new Date(),
    branchId,
    actor: courier,
    shipmentId: row.id,
    lines: extraCollectedLines(branchId, owes.id, extra),
  });
  await openCashCase(tx, {
    subject: { shipmentId: row.id },
    branchId,
    difference: extra,
    holder: owes,
    actor: courier,
    note: `قبض ${formatMoney(row.codAmount + extra)} والمتفق ${formatMoney(row.codAmount)}. الزيادة للزبون`,
  });
}

/** بلا أرقام: يقرؤه أيضاً من سيعدّ نقده */
const differs = () => new AppError(409, "amount_differs", "ما قبضه المندوب يختلف عن مبلغ الشحنة");

const lastAmountChange = (tx: Tx, shipmentId: number) =>
  elevated(tx, async () => {
    const [change] = await tx
      .select()
      .from(shipmentChanges)
      .where(and(eq(shipmentChanges.shipmentId, shipmentId), eq(shipmentChanges.kind, "amount")))
      .orderBy(desc(shipmentChanges.id))
      .limit(1);
    return change;
  });

/** الموافقة التي كتبت هذا التغيير لم يعد لها أثر، فلا تُحسب من حد من وافق */
async function dropApproval(tx: Tx, { id }: ShipmentRow, changedAt: Date): Promise<void> {
  const [approved] = await elevated(tx, () =>
    tx
      .select()
      .from(amountRequests)
      .where(and(eq(amountRequests.shipmentId, id), eq(amountRequests.status, "approved")))
      .orderBy(desc(amountRequests.id))
      .limit(1),
  );
  if (approved?.answeredAt && approved.answeredAt >= changedAt) {
    await endAmount(tx, approved.id, { status: "dropped", way: null });
  }
}
