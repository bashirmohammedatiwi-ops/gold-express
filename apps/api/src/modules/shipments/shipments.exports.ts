/** ملفات الشحنات: القائمة، وملف شحنة واحدة */
import {
  FAILURE_REASONS,
  FEE_SOURCE_LABELS,
  formatDate,
  GOVERNORATES,
  numberParam,
  type Shipment,
  type ShipmentEvent,
  type ShipmentSummary,
  STATUS_LABELS,
  shipmentChanges,
  shipmentEventLabel,
  shipmentHolder,
  shipmentListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named, searched } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { ShipmentReader } from "./shipment-reader.service.ts";

const LIST: Column<ShipmentSummary>[] = [
  { label: "رقم الشحنة", kind: "code", value: (s) => s.number },
  { label: "وصل التاجر", kind: "code", value: (s) => s.reference, excelOnly: true },
  { label: "رقمها القديم", kind: "code", value: (s) => s.oldNumber, excelOnly: true },
  { label: "التاجر", value: (s) => s.merchantName },
  { label: "المتجر", value: (s) => s.storeName, excelOnly: true },
  { label: "الزبون", value: (s) => s.recipientName },
  { label: "الهاتف", kind: "code", value: (s) => s.recipientPhone },
  { label: "المحافظة", width: 12, value: (s) => GOVERNORATES[s.governorate] },
  { label: "المنطقة", width: 15, value: (s) => s.areaName ?? "بلا منطقة" },
  { label: "من فرع", value: (s) => s.originBranchName, excelOnly: true },
  { label: "إلى فرع", value: (s) => s.destinationBranchName, excelOnly: true },
  { label: "موجودة في", value: (s) => s.currentBranchName, excelOnly: true },
  {
    label: "المبلغ (د.ع)",
    kind: "number",
    value: (s) => s.codAmount ?? UNTIL_COUNTED,
    total: true,
  },
  { label: "الحالة", width: 17, value: (s) => STATUS_LABELS[s.status] },
  {
    label: "الاتجاه",
    width: 10,
    value: (s) => (s.direction === "return" ? "راجعة" : "للزبون"),
    excelOnly: true,
  },
  { label: "بعهدة", value: shipmentHolder },
  { label: "المحاولات", kind: "number", value: (s) => s.attempts, excelOnly: true },
  {
    label: "سبب التعثر",
    value: (s) => s.failureReason && FAILURE_REASONS[s.failureReason],
    excelOnly: true,
  },
  {
    label: "مؤجلة إلى",
    value: (s) => s.postponedTo && formatDate(s.postponedTo),
    excelOnly: true,
  },
  { label: "أُضيفت", kind: "moment", value: (s) => s.createdAt, excelOnly: true },
  { label: "آخر حركة", kind: "moment", value: (s) => s.statusChangedAt },
];

const EVENTS: Column<ShipmentEvent>[] = [
  { label: "الوقت", kind: "moment", value: (e) => e.at },
  { label: "ما حدث", width: 24, value: shipmentEventLabel },
  { label: "من", value: (e) => e.actorName },
  { label: "الفرع", width: 16, value: (e) => e.branchName },
  {
    label: "التفاصيل",
    width: 40,
    value: (e) =>
      [
        e.reason && FAILURE_REASONS[e.reason],
        e.note,
        ...shipmentChanges(e.details).map((c) => `${c.label}: ${c.before} صار ${c.after}`),
      ]
        .filter(Boolean)
        .join("، "),
  },
];

const details = (s: Shipment) =>
  facts("بيانات الشحنة", [
    ["الحالة", STATUS_LABELS[s.status]],
    ["بعهدة", shipmentHolder(s)],
    ["التاجر", s.merchantName],
    ["المتجر", s.storeName],
    ["وصل التاجر", s.reference],
    ["رقمها القديم", s.oldNumber],
    ["من فرع", s.originBranchName],
    ["إلى فرع", s.destinationBranchName],
    ["الزبون", s.recipientName],
    ["الهاتف", s.recipientPhone],
    ["العنوان", `${GOVERNORATES[s.governorate]}، ${s.areaName ?? "بلا منطقة"}، ${s.address}`],
    ["المبلغ المطلوب من الزبون (د.ع)", s.codAmount ?? UNTIL_COUNTED],
    ["أجرة التوصيل (د.ع)", s.fee],
    ["مصدر الأجرة", s.pricing && FEE_SOURCE_LABELS[s.pricing.source]],
    ["قيمة البضاعة المعلنة (د.ع)", s.declaredValue],
    ["البضاعة", s.description],
    ["القطع", s.pieces],
    ["فتح الطرد قبل الدفع", s.allowOpen ? "يُسمح" : "لا يُسمح"],
    ["ملاحظة للمندوب", s.notes],
  ]);

export function shipmentExports(app: App, exporter: Exporter, reader: ShipmentReader): void {
  exporter.route(app, {
    name: "shipments",
    kind: "customers",
    hasPhones: true,
    permissions: ["shipments.read"],
    query: shipmentListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["بحث", searched(query.q)],
      ["الحالة", query.status && STATUS_LABELS[query.status]],
      ["الاتجاه", query.direction && (query.direction === "return" ? "راجعة" : "للزبون")],
      ["موجودة في فرع", named("branch", query.atBranchId)],
      ["من فرع أو إليه", named("branch", query.branchId)],
      ["الإقليم", named("region", query.regionId)],
      ["المحطة", named("station", query.stationId)],
      ["التاجر", named("merchant", query.merchantId)],
      ["بعهدة المندوب", named("user", query.courierId)],
      ["متأخرة", query.late ? "نعم" : undefined],
      ["بلا منطقة", query.needsArea ? "نعم" : undefined],
      ["خارج الدوام", query.offHours ? "تنتظر توضيحاً" : undefined],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await reader.list(actor, query, maxRows);
      return {
        title: "الشحنات",
        sheets: [sheet("الشحنات", LIST, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "shipment",
    permissions: ["shipments.read"],
    query: numberParam,
    read: async (actor, { number }) => {
      const shipment = await reader.get(actor, number);
      return {
        title: `شحنة ${number}`,
        sheets: [details(shipment), sheet("ما حدث للشحنة", EVENTS, shipment.events)],
      };
    },
  });
}
