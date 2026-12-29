/** أي ورقة وراء قيد في الدفتر. رقم الورقة في القيد نفسه، ونوعه يقول من أي جدول هي */
import type { EntryKind, Paper, PaperKind } from "@dahab/shared";
import { type SQL, sql } from "drizzle-orm";
import { ledgerEntries } from "../db/schema/index.ts";

/** ما له ورقة غير شحنته */
const BY_KIND: Partial<Record<EntryKind, PaperKind>> = {
  courier_closing: "closing",
  transfer_sent: "transfer",
  transfer_received: "transfer",
  payout: "payout",
  payout_out: "payout",
  payout_back: "payout",
  expense: "expense",
  box_check_undone: "check",
  surplus_returned: "case",
  shortage_found: "case",
  shortage_reopened: "case",
  shortage_by_company: "case",
  shortage_by_employee: "case",
  deposit_kept: "case",
  deposit_reopened: "case",
  never_collected: "case",
  compensation_charged: "charge",
  charge_relieved: "charge",
  charge_paid: "charge",
  charge_refunded: "charge",
  advance_paid: "advance",
  advance_repaid: "advance",
  advance_cash: "advance",
  advance_written_off: "advance",
  opening: "opening",
  opening_cancelled: "opening",
};

/**
 * نقص أو زيادة صندوق ظهرا في جرد، أو عند استلام نقد مندوب، أو في نقل. رقم الورقة وحده لا يفرق بينها،
 * فيفرق وقتها: كل منها يُقفل مع قيده. لاستعلام فيه جدول القيود
 */
export const DIFFERENCE_PAPER: SQL<PaperKind | null> = sql`case
  when ${ledgerEntries.kind} not in ('shortage', 'surplus') then null
  when exists (select 1 from box_checks c where c.id = ${ledgerEntries.documentId}
    and c.closed_at between ${ledgerEntries.at} and ${ledgerEntries.at} + interval '1 minute')
    then 'check'
  when exists (select 1 from cash_closings c where c.id = ${ledgerEntries.documentId}
    and c.closed_at between ${ledgerEntries.at} and ${ledgerEntries.at} + interval '1 minute')
    then 'closing'
  else 'transfer' end`;

export interface EntryAbout {
  kind: EntryKind;
  documentId: number | null;
  shipmentNumber: string | null;
  difference: PaperKind | null;
  /** شركة التوصيل في القيد: تسويتها تُقرأ في حسابها */
  carrierId: number | null;
}
export function paperOf(entry: EntryAbout): Paper | null {
  if (entry.shipmentNumber !== null) return { kind: "shipment", id: entry.shipmentNumber };
  if (entry.kind === "carrier_settled" && entry.carrierId !== null) {
    return { kind: "carrier", id: String(entry.carrierId) };
  }
  const kind = entry.difference ?? BY_KIND[entry.kind];
  if (!kind || entry.documentId === null) return null;
  return { kind, id: String(entry.documentId) };
}
