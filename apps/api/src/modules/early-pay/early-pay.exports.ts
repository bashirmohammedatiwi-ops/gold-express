/** ملف تجار «عند التسليم»: من يطلبه، ومن يعمل له وكم استعمل من سقفه */
import {
  EARLY_PAY_PAUSES,
  EARLY_PAY_STATUS_LABELS,
  EARLY_PAY_VIEW_LABELS,
  type EarlyPay,
  earlyPayListQuery,
  type Permission,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import type { EarlyPayService } from "./early-pay.service.ts";

const COLUMNS: Column<EarlyPay>[] = [
  { label: "التاجر", value: (e) => e.merchantName },
  { label: "الفرع", width: 14, value: (e) => e.branchName },
  { label: "الحالة", value: (e) => EARLY_PAY_STATUS_LABELS[e.status] },
  { label: "السقف (د.ع)", kind: "number", value: (e) => e.ceiling, total: true },
  { label: "المستعمل (د.ع)", kind: "number", value: (e) => e.used, total: true },
  { label: "طلبه", value: (e) => e.requestedByName },
  { label: "وافق عليه", value: (e) => e.decidedByName },
  { label: "قرار الإدارة", value: (e) => e.decisionNote, excelOnly: true },
  { label: "سبب الإيقاف", value: (e) => e.pauseReason && EARLY_PAY_PAUSES[e.pauseReason] },
  { label: "ينتهي", kind: "moment", value: (e) => e.endsAt },
];

export function earlyPayExports(
  app: App,
  exporter: Exporter,
  service: EarlyPayService,
  permissions: [Permission, ...Permission[]],
): void {
  exporter.route(app, {
    name: "early-pays",
    permissions,
    query: earlyPayListQuery.omit({ cursor: true }),
    filters: ({ view }) => [["القائمة", EARLY_PAY_VIEW_LABELS[view]]],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await service.list(actor, query, maxRows);
      return {
        title: "الدفع عند التسليم",
        sheets: [sheet("التجار", COLUMNS, items)],
        complete: nextCursor === null,
      };
    },
  });
}
