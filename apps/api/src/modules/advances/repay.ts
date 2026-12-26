/**
 * تسديد السلفة: من كل شحنة صار مالها جاهزاً بعد الصرف، ومن مال التاجر الجاهز، ونقداً، وشطب ما لا يُسترد.
 * نصيبها من الشحنة سطر سالب على الشحنة نفسها في حساب التاجر، فيبقى صافي حقها واضحاً.
 */
import {
  ADVANCE_FULL_REASONS,
  type AdvanceFullReason,
  type CaseOutcome,
  type Line,
  repaymentShare,
  splitRepayment,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { advances, merchantDues } from "../../db/schema/index.ts";
import { postEntry } from "../../lib/ledger.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { closeCase, lockCase } from "../cases/case-file.ts";
import { IS_READY } from "../payouts/dues.ts";
import {
  type AdvanceRow,
  type By,
  logAdvance,
  readAdvance,
  remainingOf,
  saveAdvance,
} from "./advance-file.ts";

type Due = typeof merchantDues.$inferSelect;
type Part = Pick<Due, "shipmentId" | "branchId" | "amount">;
/** السلفة تُسدد من شحنات هذا النظام. الرصيد القديم يُدفع للتاجر كما وافق عليه */
export const IS_OURS = isNotNull(merchantDues.shipmentId);

export const isFull = ({ fullFrom }: AdvanceRow): boolean =>
  fullFrom !== null && fullFrom <= new Date();

const openOf = (tx: Tx, merchantId: number) =>
  elevated(tx, async () => {
    const [open] = await tx
      .select()
      .from(advances)
      .where(and(eq(advances.merchantId, merchantId), eq(advances.status, "open")));
    return open;
  });

const readyLines = (tx: Tx, merchantId: number) =>
  elevated(tx, () =>
    tx
      .select()
      .from(merchantDues)
      .where(and(eq(merchantDues.merchantId, merchantId), IS_READY, IS_OURS))
      .orderBy(asc(merchantDues.at), asc(merchantDues.id)),
  );

const total = (lines: readonly { amount: number }[]) =>
  lines.reduce((sum, { amount }) => sum + amount, 0);

/** ما كان جاهزاً عند الصرف يبقى للتاجر كله. وما أوقفته قضية يُخصم منه حين يعود */
export const leaveReadyMoney = (tx: Tx, { id, merchantId }: AdvanceRow) =>
  elevated(tx, () =>
    tx
      .update(merchantDues)
      .set({ advanceId: id })
      .where(
        and(
          eq(merchantDues.merchantId, merchantId),
          sql`${merchantDues.amount} > 0 and ${merchantDues.advanceId} is null
            and ${merchantDues.cashAt} is not null and ${merchantDues.paidAt} is null
            and ${merchantDues.voidAt} is null and ${merchantDues.heldByCaseId} is null`,
        ),
      ),
  );

/**
 * يأخذ نصيب السلفة مما صار جاهزاً ولم يُحسب بعد. لا أثر لها إذا لم تكن للتاجر سلفة مفتوحة.
 * تعمل كل دقيقة وقبل كل دفعة، ومال التاجر مقفل، فلا يخرج مال قبل أن يُخصم منه.
 */
export async function repayFromShipments(tx: Tx, merchantId: number): Promise<void> {
  const row = await openOf(tx, merchantId);
  if (!row) return;
  const ready = await readyLines(tx, merchantId);
  const fresh = ready.filter(({ amount, advanceId }) => amount > 0 && advanceId === null);
  if (fresh.length === 0) return;
  const { rules } = await workplaceOf(tx, row.branchId);
  const taken = splitRepayment(
    fresh.map(({ amount }) => amount),
    {
      owes: Math.max(0, total(fresh) - total(ready)),
      share: repaymentShare(isFull(row), rules),
      remaining: remainingOf(row),
    },
  );
  const ids = fresh.map(({ id }) => id);
  await elevated(tx, () =>
    tx.update(merchantDues).set({ advanceId: row.id }).where(inArray(merchantDues.id, ids)),
  );
  const parts = fresh.map((due, i) => ({ ...due, amount: taken[i] ?? 0 }));
  const amount = await takeParts(tx, row, null, parts);
  if (amount === 0) return;
  await logAdvance(tx, row, null, { event: "from_shipments", amount });
  await settle(tx, row, null, { repaid: row.repaid + amount });
}

/** ما يستطيع أن يسدده الآن من ماله الجاهز */
export async function readyMoney(tx: Tx, merchantId: number): Promise<number> {
  return Math.max(0, total(await readyLines(tx, merchantId)));
}

export async function repayFromReady(
  tx: Tx,
  row: AdvanceRow,
  by: By | null,
  wanted: number,
): Promise<void> {
  const byShipment = new Map<number | null, Part>();
  for (const { shipmentId, branchId, amount } of await readyLines(tx, row.merchantId)) {
    const known = byShipment.get(shipmentId);
    if (known) known.amount += amount;
    else byShipment.set(shipmentId, { shipmentId, branchId, amount });
  }
  let left = wanted;
  const parts = [...byShipment.values()].map((part) => {
    const amount = Math.min(left, Math.max(0, part.amount));
    left -= amount;
    return { ...part, amount };
  });
  const amount = await takeParts(tx, row, by, parts);
  await logAdvance(tx, row, by, { event: "repay_ready", action: "advance.repaid", amount });
  await settle(tx, row, by, { repaid: row.repaid + amount });
}

/** أُوقف حسابه: يُسدد الباقي من ماله الجاهز أولاً، ثم من كل ما يصل بعده */
export async function repayAll(tx: Tx, merchantId: number): Promise<void> {
  await repayFromShipments(tx, merchantId);
  const row = await openOf(tx, merchantId);
  if (!row) return;
  await takeEverything(tx, row, "merchant_stopped");
  const amount = Math.min(await readyMoney(tx, merchantId), remainingOf(row));
  if (amount > 0) await repayFromReady(tx, row, null, amount);
}

export async function repayInCash(tx: Tx, row: AdvanceRow, by: By, amount: number, box: Line) {
  await post(tx, row, by, "advance_cash", amount, box);
  await logAdvance(tx, row, by, { event: "repay", action: "advance.repaid", amount });
  await settle(tx, row, by, { repaid: row.repaid + amount });
}

export async function writeOff(tx: Tx, row: AdvanceRow, by: By, note: string): Promise<void> {
  const amount = remainingOf(row);
  await post(tx, row, by, "advance_written_off", amount, {
    account: "bad_debt_expense",
    branchId: row.branchId,
    change: amount,
  });
  await logAdvance(tx, row, by, {
    event: "write_off",
    action: "advance.written_off",
    amount,
    note,
  });
  await settle(tx, row, by, { writtenOff: row.writtenOff + amount });
}

/** لا رجعة فيه لهذه السلفة، حتى لا يتغير ما يُخصم منه كل يوم */
export async function takeEverything(
  tx: Tx,
  row: AdvanceRow,
  reason: AdvanceFullReason,
): Promise<void> {
  if (isFull(row)) return;
  await saveAdvance(tx, row.id, { fullFrom: new Date(), fullReason: reason });
  await logAdvance(tx, row, null, {
    event: "full",
    action: "advance.full",
    note: ADVANCE_FULL_REASONS[reason],
  });
}

/** سطر سالب لكل شحنة أخذت السلفة منها. يرجع مجموعها */
async function takeParts(tx: Tx, row: AdvanceRow, by: By | null, parts: Part[]): Promise<number> {
  const taken = parts.filter(({ amount }) => amount > 0);
  const amount = total(taken);
  if (amount === 0) return 0;
  const now = new Date();
  await elevated(tx, () =>
    tx.insert(merchantDues).values(
      taken.map((part) => ({
        kind: "advance_repaid" as const,
        merchantId: row.merchantId,
        shipmentId: part.shipmentId,
        branchId: part.branchId,
        amount: -part.amount,
        at: now,
        cashAt: now,
        advanceId: row.id,
      })),
    ),
  );
  await post(tx, row, by, "advance_repaid", amount, {
    account: "merchant_due",
    merchantId: row.merchantId,
    change: -amount,
  });
  return amount;
}

const post = (
  tx: Tx,
  row: AdvanceRow,
  by: By | null,
  kind: "advance_repaid" | "advance_cash" | "advance_written_off",
  amount: number,
  against: Line,
) =>
  postEntry(tx, {
    kind,
    at: new Date(),
    branchId: row.branchId,
    actor: by?.actor ?? null,
    documentId: row.id,
    lines: [against, { account: "merchant_advance", merchantId: row.merchantId, change: -amount }],
  });

/** تنتهي حين لا يبقى منها شيء، ومعها قضية دينها */
async function settle(
  tx: Tx,
  { id }: AdvanceRow,
  by: By | null,
  values: { repaid: number } | { writtenOff: number },
): Promise<void> {
  const row = { ...(await readAdvance(tx, id)), ...values };
  if (remainingOf(row) > 0) return void (await saveAdvance(tx, id, values));
  const isWrittenOff = row.writtenOff > 0;
  await saveAdvance(tx, id, {
    ...values,
    status: isWrittenOff ? "written_off" : "repaid",
    endedAt: new Date(),
  });
  if (row.caseId === null) return;
  const debt = await lockCase(tx, row.caseId);
  if (debt.closedAt) return;
  const outcome: CaseOutcome = isWrittenOff ? "company_bears" : "debt_paid";
  await closeCase(tx, debt, { outcome, actor: by?.actor ?? null, note: null });
}
