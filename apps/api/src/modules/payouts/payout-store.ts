/** ما تكتبه خطوات الدفعة: خروج مالها، وحفظها، وتسجيلها */
import { type AuditAction, boxLine, type Line } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues, payouts } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { boxTooSmall, lockBox, postEntry } from "../../lib/ledger.ts";
import type { PayoutRow } from "./payout-rules.ts";

export const boxOf = (actor: Actor, row: PayoutRow) => ({
  branchId: row.branchId,
  userId: actor.id,
});

export function carrierOf(row: PayoutRow): string {
  if (row.carrierId === null) throw new Error(`payout ${row.id} is out with no carrier`);
  return row.carrierId;
}

export async function assertInBox(tx: Tx, actor: Actor, row: PayoutRow): Promise<void> {
  if ((await lockBox(tx, boxOf(actor, row))) < row.amount) throw boxTooSmall();
}

/** ينقص مستحق التاجر، من الصندوق أو ممن كان يحمل المبلغ */
export async function settle(
  tx: Tx,
  actor: Actor,
  row: PayoutRow,
  receiverName: string,
  box: ReturnType<typeof boxOf> | null,
  values: Partial<typeof payouts.$inferInsert>,
): Promise<void> {
  const now = new Date();
  const from: Line = box
    ? boxLine(box, -row.amount)
    : { account: "cash_in_transit", userId: carrierOf(row), change: -row.amount };
  // الكشف المجمع يدفع لكل تاجر فيه ما له، فيبقى دفتر كل منهم مضبوطاً
  const paid = await elevated(tx, () =>
    tx
      .select({
        merchantId: merchantDues.merchantId,
        amount: sql<number>`sum(${merchantDues.amount})`.mapWith(Number),
      })
      .from(merchantDues)
      .where(eq(merchantDues.payoutId, row.id))
      .groupBy(merchantDues.merchantId)
      .orderBy(merchantDues.merchantId),
  );
  await postEntry(tx, {
    kind: "payout",
    at: now,
    branchId: row.branchId,
    actor,
    documentId: row.id,
    lines: [
      ...paid
        .filter(({ amount }) => amount !== 0)
        .map(({ merchantId, amount }) => ({
          ...{ account: "merchant_due" as const, merchantId, change: -amount },
        })),
      from,
    ],
  });
  await elevated(tx, () =>
    tx.update(merchantDues).set({ paidAt: now }).where(eq(merchantDues.payoutId, row.id)),
  );
  await save(tx, row.id, { ...values, status: "paid", paidAt: now, endedAt: now, receiverName });
}

export const save = (tx: Tx, id: number, values: Partial<typeof payouts.$inferInsert>) =>
  elevated(tx, () => tx.update(payouts).set(values).where(eq(payouts.id, id)));

/** انتهت بلا دفع، فلا تنتظر أحداً */
export const end = (
  tx: Tx,
  id: number,
  values: Partial<typeof payouts.$inferInsert> & { status: "cancelled" | "rejected" },
) => save(tx, id, { ...values, ownerBy: null, endedAt: new Date() });

export const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: AuditAction,
  row: PayoutRow,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: row.merchantName },
    branchId: row.branchId,
    after,
  });
