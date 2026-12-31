/** ملفات التاجر المالية: حسابه، وقائمة الدفعات، وكشف دفعة واحدة بشحناتها */
import {
  DUE_PLACE_LABELS,
  type Due,
  dueListQuery,
  dueText,
  idParam,
  PAYOUT_METHOD_LABELS,
  PAYOUT_REFUSALS,
  PAYOUT_STATUS_LABELS,
  PAYOUT_VIEW_LABELS,
  type Payable,
  type Payout,
  type PayoutStatus,
  type Permission,
  payableQuery,
  payoutListQuery,
} from "@dahab/shared";
import { BLANK, type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named, searched } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { BalancesService } from "./balances.ts";
import type { PayoutsService } from "./payouts.service.ts";

const DUES: Column<Due>[] = [
  { label: "رقم الشحنة", value: (d) => d.number },
  { label: "الزبون", value: (d) => d.recipientName },
  { label: "السبب", value: (d) => dueText(d) },
  { label: "التاريخ", kind: "moment", value: (d) => d.at },
  { label: "قبضنا (د.ع)", kind: "number", value: (d) => d.cash, total: true },
  { label: "أجرتنا (د.ع)", kind: "number", value: (d) => d.fee, total: true },
  { label: "للتاجر (د.ع)", kind: "number", value: (d) => d.amount, total: true },
  { label: "أين المال", value: (d) => DUE_PLACE_LABELS[d.place] },
];
/** كشف الشريك فيه شحنات تجار كثيرين، فيُكتب لمن كل سطر. وفي غيره لا معنى للعمود */
export const withMerchant = <T extends { merchantName: string | null }>(
  columns: Column<T>[],
  rows: readonly T[],
): Column<T>[] =>
  rows.some(({ merchantName }) => merchantName !== null)
    ? [...columns, { label: "التاجر", value: (d) => d.merchantName }]
    : columns;
const PAYOUTS: Column<Payout>[] = [
  { label: "الرقم", kind: "number", width: 10, value: (p) => p.id },
  { label: "التاجر", value: (p) => p.merchantName },
  { label: "الفرع", width: 14, value: (p) => p.branchName },
  { label: "الحالة", value: (p) => PAYOUT_STATUS_LABELS[p.status] },
  { label: "الشحنات", kind: "number", value: (p) => p.lineCount, total: true },
  { label: "المبلغ (د.ع)", kind: "number", value: (p) => p.amount, total: true },
  { label: "أعدّها", value: (p) => p.preparedByName },
  { label: "وافق عليها", value: (p) => p.approvedByName },
  { label: "استلمها", value: (p) => p.receiverName },
  { label: "سُلّمت", kind: "moment", value: (p) => p.paidAt },
];
const PAYABLE: Column<Payable>[] = [
  { label: "التاجر", value: (p) => p.merchantName },
  { label: "الشحنات", kind: "number", value: (p) => p.shipments, total: true },
  { label: "جاهز للدفع (د.ع)", kind: "number", value: (p) => p.available, total: true },
];

const VOID: readonly PayoutStatus[] = ["cancelled", "rejected"];
const DRAFT: readonly PayoutStatus[] = ["requested", "reviewed"];
const stampOf = (status: PayoutStatus) => {
  if (VOID.includes(status)) return "ملغى";
  return DRAFT.includes(status) ? "مسودة" : null;
};

export function payoutExports(
  app: App,
  exporter: Exporter,
  payouts: PayoutsService,
  balances: BalancesService,
  sees: [Permission, ...Permission[]],
): void {
  exporter.route(app, {
    name: "payable-merchants",
    permissions: ["payouts.prepare", "money.read"],
    query: payableQuery,
    filters: ({ branchId, q }) => [
      ["الفرع", named("branch", branchId)],
      ["البحث", searched(q)],
    ],
    read: async (actor, query) => ({
      title: "تجار لهم مال جاهز",
      sheets: [sheet("التجار", PAYABLE, await balances.payable(actor, query))],
      complete: true,
    }),
  });
  exporter.route(app, {
    name: "payouts",
    permissions: sees,
    query: payoutListQuery.omit({ cursor: true }),
    filters: ({ branchId, merchantId, view }) => [
      ["الفرع", named("branch", branchId)],
      ["التاجر", named("merchant", merchantId)],
      ["القائمة", view && PAYOUT_VIEW_LABELS[view]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await payouts.list(actor, query, maxRows);
      return {
        title: "حسابات التاجر",
        sheets: [sheet("الدفعات", PAYOUTS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "payout",
    kind: "document",
    permissions: sees,
    query: idParam,
    filters: () => [],
    read: async (actor, { id }, maxRows) => {
      // سطر فوق الحد يكفي ليُعرف أن الملف لا يتسع لها
      const p = await payouts.get(actor, id, maxRows + 1);
      return {
        title: `دفعة ${p.merchantName} رقم ${p.id}`,
        stamp: stampOf(p.status),
        sheets: [
          facts("الدفعة", [
            ["التاجر", p.merchantName],
            ["الفرع", p.branchName],
            ["الحالة", PAYOUT_STATUS_LABELS[p.status]],
            ["المبلغ (د.ع)", p.amount],
            ["طريقة الاستلام", PAYOUT_METHOD_LABELS[p.method]],
            ["أعدّها", p.preparedByName],
            ["راجعها", p.reviewedByName],
            ["وافق أولاً", p.firstApprovedByName],
            ["وافق عليها", p.approvedByName],
            ["أخرجها من الصندوق", p.paidByName],
            ["حملها", p.carrierName],
            ["استلمها", p.receiverName],
            ["سبب الرفض", p.refusal && PAYOUT_REFUSALS[p.refusal]],
            ["ملاحظة", p.note],
            // تُطبع لمن يحمل النقد إلى التاجر، فيوقّع التاجر عليها
            ["توقيع من استلمها", p.receiverName || VOID.includes(p.status) ? null : BLANK],
          ]),
          sheet("الشحنات", withMerchant(DUES, p.lines), p.lines),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "merchant-money",
    permissions: sees,
    query: idParam.extend(dueListQuery.omit({ cursor: true }).shape),
    filters: ({ id, place }) => [
      ["التاجر", named("merchant", id)],
      ["أين المال", place && DUE_PLACE_LABELS[place]],
    ],
    read: async (actor, { id, place }, maxRows) => {
      const balance = await balances.get(actor, id);
      const { items, nextCursor } = await balances.dues(
        actor,
        id,
        { place, cursor: undefined },
        maxRows,
      );
      return {
        title: "حساب التاجر",
        sheets: [
          facts("الرصيد", [
            ["المستحق (د.ع)", balance.due],
            ["ينتظر وصول المال (د.ع)", balance.waiting],
            ["محجوز في دفعة (د.ع)", balance.reserved],
            ["جاهز للدفع (د.ع)", balance.available],
            ["عليه (د.ع)", balance.owes],
            ["شحنات لم تُسلَّم بعد (د.ع)", balance.expected],
          ]),
          sheet("الشحنات", withMerchant(DUES, items), items),
        ],
        complete: nextCursor === null,
      };
    },
  });
}
