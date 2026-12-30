/** ملفات المندوبين: جدولهم، وقائمة مندوب واحد، والإجازات */
import {
  type CourierLeave,
  type CourierRow,
  courierParam,
  courierRowsQuery,
  DAY_STATE_LABELS,
  formatDate,
  formatDateTime,
  type HeldShipmentRow,
  OPERATIONS,
  RETURN_REASONS,
  reasonShown,
  type UnplacedResult,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { CourierDaysService } from "./courier-days.service.ts";
import type { CouriersService } from "./couriers.service.ts";

const stateOf = (c: CourierRow) => {
  if (!c.isActive) return "متوقف";
  return c.onLeave ? "مجاز" : DAY_STATE_LABELS[c.state];
};

const COURIERS: Column<CourierRow>[] = [
  { label: "المندوب", value: (c) => c.courierName },
  { label: "المندوب الرئيسي", value: (c) => c.main?.name ?? null },
  { label: "يومه", value: (c) => stateOf(c) },
  { label: "معه", kind: "number", value: (c) => c.held, total: true },
  { label: "القيمة (د.ع)", kind: "number", value: (c) => c.heldValue, total: true },
  { label: "مُسحت عند الرجوع", kind: "number", value: (c) => c.kept, total: true },
  { label: "طال بقاؤها معه", kind: "number", value: (c) => c.heldLong, total: true },
  { label: "تعود اليوم", kind: "number", value: (c) => c.mustReturn, total: true },
  { label: "موزعة عليه", kind: "number", value: (c) => c.planned, total: true },
  { label: "حمولته", kind: "number", value: (c) => c.load },
  { label: "مناطقه", width: 30, value: (c) => c.areas.map(({ name }) => name).join("، ") },
];

const HELD: Column<HeldShipmentRow>[] = [
  { label: "رقم الشحنة", kind: "code", value: (s) => s.number },
  { label: "الزبون", value: (s) => s.recipientName },
  { label: "المنطقة", width: 15, value: (s) => s.areaName },
  { label: "العنوان", width: 28, value: (s) => s.address },
  { label: "المبلغ (د.ع)", kind: "number", value: (s) => s.codAmount, total: true },
  {
    label: "آخر نتيجة",
    value: (s) => (s.postponedTo ? `مؤجلة إلى ${formatDate(s.postponedTo)}` : reasonShown(s)),
  },
  { label: "يومها معه", kind: "number", width: 9, value: (s) => s.dayNumber },
  { label: "تعود لأن", value: (s) => s.mustReturn && RETURN_REASONS[s.mustReturn] },
];

const UNPLACED: Column<UnplacedResult>[] = [
  { label: "رقم الشحنة", kind: "code", value: (r) => r.number },
  { label: "ما سجله", value: (r) => OPERATIONS[r.result].label },
  { label: "قبض (د.ع)", kind: "number", value: (r) => r.collected },
  { label: "متى", kind: "moment", value: (r) => r.happenedAt },
  { label: "لماذا لم تُقبل", width: 34, value: (r) => r.message },
];

const LEAVES: Column<CourierLeave>[] = [
  { label: "المندوب", value: (l) => l.courierName },
  { label: "من", value: (l) => formatDate(l.from) },
  { label: "إلى", value: (l) => formatDate(l.to) },
  { label: "ملاحظة", value: (l) => l.note },
];

export function courierDayExports(
  app: App,
  exporter: Exporter,
  days: CourierDaysService,
  couriers: CouriersService,
): void {
  exporter.route(app, {
    name: "couriers",
    permissions: ["branches.read", "couriers.witness", "couriers.supervise"],
    query: courierRowsQuery,
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, { branchId }) => ({
      title: "المندوبون والباقي معهم",
      sheets: [
        sheet("المندوبون", COURIERS, await couriers.list(actor, branchId)),
        sheet("الإجازات", LEAVES, await couriers.leaves(actor, branchId)),
      ],
    }),
  });
  exporter.route(app, {
    name: "courier-day",
    // المندوب ينزّل قائمته هو
    permissions: ["branches.read", "couriers.witness", "couriers.supervise", "shipments.carry"],
    query: courierParam,
    read: async (actor, { courierId }) => {
      const day = await days.get(actor, courierId);
      return {
        title: `قائمة ${day.courierName}`,
        sheets: [
          facts("اليوم", [
            ["المندوب", day.courierName],
            ["المندوب الرئيسي", day.main?.name ?? null],
            ["الفرع", day.branchName],
            ["اليوم", formatDate(day.day)],
            ["الحالة", DAY_STATE_LABELS[day.state]],
            ["وافق على", day.acceptedCount],
            ["بمبلغ (د.ع)", day.acceptedAmount],
            ["انتهى", day.closedAt && formatDateTime(day.closedAt)],
            ["الشاهد", day.witnessName],
          ]),
          sheet("معه الآن", HELD, day.held),
          sheet("نتائج تنتظر المشرف", UNPLACED, day.unplaced),
        ],
      };
    },
  });
}
