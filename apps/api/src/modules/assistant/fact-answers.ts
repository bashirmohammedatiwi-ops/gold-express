/** ردود يكتبها السيرفر من بيانات النظام. النموذج يعرف أن السؤال عنها، ولا يكتب كلمة منها */
import { formatDate, formatMoney, ownState } from "@dahab/shared";
import { and, desc, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { payouts, shipments } from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { hasOpenCase } from "../changes/change-facts.ts";
import { sumsOf } from "../payouts/balances.ts";
import { PAYOUT_IS_OPEN } from "../payouts/dues.ts";
import { replyTime } from "../payouts/open-payout.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import type { TicketRow } from "../tickets/ticket-file.ts";
import { viewTracked } from "../tracking/track-view.ts";

/** يُنادى بصلاحية النظام. null إذا لم يكفِ ما عندنا، فيجيب موظف */
export async function factAnswer(tx: Tx, ticket: TicketRow): Promise<string | null> {
  if (ticket.topic === "payout") return moneyAnswer(tx, ticket);
  if (ticket.topic !== "where_is" || ticket.shipmentId === null) return null;
  const [row] = await tx.select().from(shipments).where(eq(shipments.id, ticket.shipmentId));
  // ما عليها قضية يتابعها صاحبها، ولا يُقال عنها «في الطريق»
  if (!row || row.status === "lost" || (await hasOpenCase(tx, row.id))) return null;
  return ticket.asker === "customer" ? customerAnswer(tx, row) : merchantAnswer(tx, row);
}

async function customerAnswer(tx: Tx, row: ShipmentRow): Promise<string> {
  const { title, note } = await viewTracked(tx, row, []);
  return [title, note].filter(Boolean).join(". ");
}

async function merchantAnswer(tx: Tx, row: ShipmentRow): Promise<string> {
  const { today } = await workplaceOf(tx, row.currentBranchId);
  const isPostponed = row.postponedTo !== null && row.postponedTo >= today;
  const { title } = ownState({
    status: row.status,
    direction: row.direction,
    returnDecided: row.returnDecidedAt !== null,
    failureReason: row.failureReason,
    reasonText: row.reasonText,
    need: null,
    isPostponed,
  });
  return [
    `شحنة ${row.recipientName ?? "زبونك"} رقم ${row.number}: ${title}، منذ ${formatDate(row.statusChangedAt.toISOString())}.`,
    ...(isPostponed && row.postponedTo ? [`موعدها ${formatDate(row.postponedTo)}.`] : []),
  ].join(" ");
}

async function moneyAnswer(tx: Tx, { merchantId, branchId }: TicketRow): Promise<string | null> {
  if (merchantId === null) return null;
  const [open] = await tx
    .select()
    .from(payouts)
    .where(and(eq(payouts.merchantId, merchantId), PAYOUT_IS_OPEN))
    .orderBy(desc(payouts.id))
    .limit(1);
  if (open) {
    const amount = formatMoney(open.amount);
    if (open.status === "approved") return `وافقنا على كشفك بمبلغ ${amount}، وهو جاهز للدفع.`;
    if (open.ownerBy) return `كشفك بمبلغ ${amount} ينتظر تأكيد صاحب الحساب.`;
    return `كشفك بمبلغ ${amount} عندنا، ونرد عليه قبل ${formatDate(open.dueAt.toISOString())}.`;
  }
  const { ready, waiting } = await sumsOf(tx, merchantId);
  if (ready <= 0) {
    return `لا يوجد مبلغ جاهز للسحب الآن. ينتظر وصول النقد إلينا ${formatMoney(waiting)}.`;
  }
  const replyBy = replyTime(await workplaceOf(tx, branchId));
  return `تستطيع أن تسحب الآن ${formatMoney(ready)}. اطلبها من «مالي»، ونرد قبل ${formatDate(replyBy.toISOString())}.`;
}
