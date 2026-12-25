/** خطوات السلفة بعد أن فُحص الحق فيها. مال التاجر مقفل قبلها كلها */
import { type AdvanceAction, type AdvanceStepBody, boxLine } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { boxTooSmall, lockBox, postEntry } from "../../lib/ledger.ts";
import { endOfWorkDay, workplaceOf } from "../../lib/workplace.ts";
import {
  type AdvanceRow,
  type By,
  LIMIT,
  logAdvance,
  remainingOf,
  saveAdvance,
  termsOf,
} from "./advance-file.ts";
import { standingOf } from "./quote.ts";
import { leaveReadyMoney, readyMoney, repayFromReady, repayInCash, writeOff } from "./repay.ts";

const DAY = 86_400_000;
type StepOf<Step extends AdvanceAction> = Extract<AdvanceStepBody, { step: Step }>;

export function takeStep(tx: Tx, row: AdvanceRow, by: By, body: AdvanceStepBody): Promise<void> {
  switch (body.step) {
    case "approve":
      return approve(tx, row, by, body);
    case "reject":
      return reject(tx, row, by, body.note);
    case "pay":
      return pay(tx, row, by, body);
    case "repay":
      return repay(tx, row, by, body);
    case "repay_ready":
      return repayReady(tx, row, by, body);
    case "write_off":
      assertUnchanged(row, body.remaining);
      return writeOff(tx, row, by, body.note);
  }
}

async function approve(
  tx: Tx,
  row: AdvanceRow,
  by: By,
  { amount, note }: StepOf<"approve">,
): Promise<void> {
  const most = await mostFor(tx, row);
  if (amount > most) throw tooMuch(most);
  await LIMIT.assertRoom(tx, row.merchantId, amount, "amount");
  const place = await workplaceOf(tx, row.branchId);
  await saveAdvance(tx, row.id, {
    status: "approved",
    amount,
    decidedBy: by.actor.id,
    decidedByName: by.actor.fullName,
    decisionNote: note,
    payBy: endOfWorkDay(place, place.rules.advancePayDays),
  });
  await logAdvance(tx, row, by, { event: "approve", action: "advance.approved", amount, note });
}

async function reject(tx: Tx, row: AdvanceRow, by: By, note: string): Promise<void> {
  const isOwn = by.actor.id === row.requestedBy;
  await saveAdvance(tx, row.id, {
    status: "rejected",
    decisionNote: note,
    endedAt: new Date(),
    ...(!isOwn && { decidedBy: by.actor.id, decidedByName: by.actor.fullName }),
  });
  await logAdvance(tx, row, by, { event: "reject", action: "advance.rejected", note });
}

/** يُصرف الأقل من الموافق عليه والسقف الآن. والتاجر وقّع على مبلغ، فإن تغيّر يوقّع من جديد */
async function pay(
  tx: Tx,
  row: AdvanceRow,
  by: By,
  { amount, paper, receiverName }: StepOf<"pay">,
): Promise<void> {
  const payable = Math.min(row.amount, await mostFor(tx, row));
  if (payable === 0) throw new AppError(409, "advance_blocked", "لا يسمح سقف التاجر بصرفها الآن");
  if (amount !== payable) {
    throw new AppError(
      409,
      "changed",
      `تغيّر السقف، والمسموح الآن ${payable.toLocaleString("en")} د.ع. يوقّع التاجر على المبلغ الجديد`,
    );
  }
  await LIMIT.assertRoom(tx, row.merchantId, amount, "amount");
  const box = { branchId: row.branchId, userId: by.actor.id };
  if ((await lockBox(tx, box)) < amount) throw boxTooSmall();
  const { rules } = await workplaceOf(tx, row.branchId);
  const now = new Date();
  await postEntry(tx, {
    kind: "advance_paid",
    at: now,
    branchId: row.branchId,
    actor: by.actor,
    documentId: row.id,
    lines: [
      { account: "merchant_advance", merchantId: row.merchantId, change: amount },
      boxLine(box, -amount),
    ],
  });
  await leaveReadyMoney(tx, row);
  await saveAdvance(tx, row.id, {
    status: "open",
    amount,
    paper,
    receiverName,
    paidAt: now,
    paidBy: by.actor.id,
    paidByName: by.actor.fullName,
    fullFrom: new Date(now.getTime() + rules.advanceFullDays * DAY),
    checkedAt: now,
  });
  await logAdvance(tx, row, by, {
    event: "pay",
    action: "advance.paid",
    amount,
    note: `السند ${paper}`,
    details: { receiver: receiverName },
  });
}

async function repay(
  tx: Tx,
  row: AdvanceRow,
  by: By,
  { amount, remaining }: StepOf<"repay">,
): Promise<void> {
  assertUnchanged(row, remaining);
  if (amount > remaining) throw invalidField("amount", "أكثر من الباقي عليه");
  const box = { branchId: row.branchId, userId: by.actor.id };
  await repayInCash(tx, row, by, amount, boxLine(box, amount));
}

async function repayReady(
  tx: Tx,
  row: AdvanceRow,
  by: By,
  { amount, remaining }: StepOf<"repay_ready">,
): Promise<void> {
  assertUnchanged(row, remaining);
  const most = Math.min(remaining, await readyMoney(tx, row.merchantId));
  if (amount > most) throw tooMuch(most);
  await repayFromReady(tx, row, by, amount);
}

/** شحنة وصل مالها، أو ضغطة ثانية: الباقي تغيّر عما كان على الشاشة */
function assertUnchanged(row: AdvanceRow, seen: number): void {
  if (remainingOf(row) !== seen) {
    throw new AppError(409, "changed", "تغيّر الباقي من السلفة. راجع الرقم الجديد");
  }
}

export const tooMuch = (most: number) =>
  invalidField("amount", `أكثر مبلغ مسموح الآن ${most.toLocaleString("en")} د.ع`);
/** أكثر ما يُصرف له الآن. صفر إذا أُغلقت له أو اختل شرط */
export async function mostFor(tx: Tx, { merchantId }: AdvanceRow): Promise<number> {
  const merchant = await elevated(tx, async () =>
    onlyRow(await tx.select().from(merchants).where(eq(merchants.id, merchantId))),
  );
  const ceiling = (await LIMIT.isOpen(tx)) ? await termsOf(tx, merchantId) : null;
  const { quote, conditions } = await standingOf(tx, merchant);
  const isAllowed = merchant.isActive && conditions.every(({ isMet }) => isMet);
  return ceiling !== null && isAllowed ? Math.min(ceiling, quote.ceiling) : 0;
}
