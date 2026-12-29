/** ملفات مال التاجر: رصيده بشحناته، وكشوفه، وكشف واحد */
import {
  DUE_PLACE_LABELS,
  dueText,
  idParam,
  OWN_DUE_LABELS,
  OWN_METHOD_LABELS,
  OWN_PAYOUT_LABELS,
  type OwnDue,
  type OwnPayout,
  ownDueListQuery,
  ownPayoutListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import { withMerchant } from "../payouts/payouts.exports.ts";
import type { OwnMoneyService } from "./own-money.service.ts";

const DUES: Column<OwnDue>[] = [
  { label: "رقم الشحنة", value: (d) => d.number },
  { label: "الزبون", value: (d) => d.recipientName },
  { label: "السبب", value: (d) => dueText(d, OWN_DUE_LABELS) },
  { label: "التاريخ", kind: "moment", value: (d) => d.at },
  { label: "من الزبون (د.ع)", kind: "number", value: (d) => d.cash, total: true },
  { label: "الأجرة (د.ع)", kind: "number", value: (d) => d.fee, total: true },
  { label: "الصافي لك (د.ع)", kind: "number", value: (d) => d.amount, total: true },
];
export const PLACED: Column<OwnDue>[] = [
  ...DUES,
  { label: "أين المال", value: (d) => DUE_PLACE_LABELS[d.place] },
];
const PAYOUTS: Column<OwnPayout>[] = [
  { label: "الكشف", kind: "number", width: 10, value: (p) => p.id },
  { label: "التاريخ", kind: "moment", value: (p) => p.at },
  { label: "الحالة", value: (p) => OWN_PAYOUT_LABELS[p.status] },
  { label: "الشحنات", kind: "number", value: (p) => p.lineCount, total: true },
  { label: "من الزبائن (د.ع)", kind: "number", value: (p) => p.cash, total: true },
  { label: "الأجرة (د.ع)", kind: "number", value: (p) => p.fee, total: true },
  { label: "الصافي لك (د.ع)", kind: "number", value: (p) => p.amount, total: true },
  { label: "طلبه", value: (p) => p.askedByName },
  { label: "استلمه", value: (p) => p.receiverName },
  { label: "دُفع", kind: "moment", value: (p) => p.paidAt },
];

export function ownMoneyExports(app: App, exporter: MemberExporter, money: OwnMoneyService): void {
  exporter.route(app, {
    name: "my-money",
    powers: ["money.use"],
    hasCustomers: true,
    query: ownDueListQuery.pick({ place: true, kind: true }),
    read: async (member, { place, kind }, maxRows) => {
      const now = await money.get(member);
      const { items, nextCursor } = await money.dues(member, { place, kind }, maxRows);
      return {
        title: kind === "opening" ? "رصيدك من النظام القديم" : "حسابي",
        sheets: [
          facts("الرصيد", [
            ["يمكن سحبه الآن (د.ع)", now.available],
            ["ينتظر نقد المندوبين (د.ع)", now.waiting],
            ["قيد التحقق (د.ع)", now.held],
            ["محجوز لدفعة (د.ع)", now.reserved],
            ["سقف الدفع عند التسليم (د.ع)", now.early?.ceiling ?? null],
            ["استُعمل من السقف (د.ع)", now.early?.used ?? null],
            ["عليك (د.ع)", now.owes],
            ["كل المستحق (د.ع)", now.due],
            ["شحنات لم تُسلَّم بعد (د.ع)", now.expected],
          ]),
          sheet("الشحنات", withMerchant(PLACED, items), items),
        ],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "my-payouts",
    powers: ["money.use"],
    query: ownPayoutListQuery.omit({ cursor: true }),
    read: async (member, _, maxRows) => {
      const { items, nextCursor } = await money.payouts(member, {}, maxRows);
      return {
        title: "الكشوف",
        sheets: [sheet("الكشوف", PAYOUTS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "my-payout",
    powers: ["money.use"],
    query: idParam,
    read: async (member, { id }, maxRows) => {
      const p = await money.payout(member, id);
      const { items, nextCursor } = await money.dues(member, { payoutId: id }, maxRows);
      return {
        title: `كشف رقم ${id}`,
        sheets: [
          facts("الكشف", [
            ["الحالة", OWN_PAYOUT_LABELS[p.status]],
            ["من الزبائن (د.ع)", p.cash],
            ["الأجرة (د.ع)", p.fee],
            ["الصافي لك (د.ع)", p.amount],
            ["طريقة الاستلام", OWN_METHOD_LABELS[p.method]],
            ["طلبه", p.askedByName],
            ["استلمه", p.receiverName],
            ["السبب", p.reason],
          ]),
          sheet("الشحنات", withMerchant(DUES, items), items),
        ],
        complete: nextCursor === null,
      };
    },
  });
}
