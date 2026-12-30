/** ملفات شحنات التاجر من تطبيقه. الأجرة والصافي عمودان لمن يراهما فقط */
import {
  formatDate,
  GOVERNORATES,
  numberParam,
  OWN_PLACES,
  OWN_VIEWS,
  type OwnShipmentStep,
  type OwnShipmentSummary,
  ownShipmentListQuery,
  parcelHandling,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import type { OwnShipmentsReader } from "./own-shipments.reader.ts";

export const LIST: Column<OwnShipmentSummary>[] = [
  { label: "رقم الشحنة", kind: "code", value: (s) => s.number },
  { label: "رقم الوصل", kind: "code", value: (s) => s.reference, excelOnly: true },
  { label: "مناولة الطرد", value: parcelHandling, excelOnly: true },
  { label: "المتجر", value: (s) => s.storeName, excelOnly: true },
  { label: "الزبون", width: 24, value: (s) => s.recipientName },
  { label: "الهاتف", kind: "code", value: (s) => s.recipientPhone },
  { label: "المحافظة", width: 12, value: (s) => GOVERNORATES[s.governorate] },
  { label: "المنطقة", width: 15, value: (s) => s.areaName },
  { label: "يدفع الزبون (د.ع)", kind: "number", value: (s) => s.codAmount, total: true },
  { label: "أين هي", width: 14, value: (s) => s.placeText },
  { label: "الحالة", width: 20, value: (s) => s.title },
  {
    label: "موعدها",
    value: (s) => s.postponedTo && formatDate(s.postponedTo),
    excelOnly: true,
  },
  { label: "أُضيفت", kind: "moment", value: (s) => s.createdAt },
  { label: "آخر حركة", kind: "moment", value: (s) => s.statusChangedAt, excelOnly: true },
];
const STEPS: Column<OwnShipmentStep>[] = [
  { label: "الوقت", kind: "moment", value: (s) => s.at },
  { label: "ما حدث", width: 30, value: (s) => s.title },
  { label: "أين أو من", width: 26, value: (s) => s.by },
];

export function ownShipmentExports(
  app: App,
  exporter: MemberExporter,
  reader: OwnShipmentsReader,
): void {
  exporter.route(app, {
    name: "my-shipments",
    powers: ["shipments.read"],
    hasCustomers: true,
    query: ownShipmentListQuery.omit({ cursor: true, code: true }),
    read: async (member, query, maxRows) => {
      const { items, nextCursor } = await reader.list(member, query, maxRows);
      const { q, place, view } = query;
      const title = `شحناتي: ${q ?? (place ? OWN_PLACES[place] : OWN_VIEWS[view])}`;
      return { title, sheets: [sheet("الشحنات", LIST, items)], complete: nextCursor === null };
    },
  });
  exporter.route(app, {
    name: "my-shipment",
    powers: ["shipments.read"],
    hasCustomers: true,
    query: numberParam,
    read: async (member, { number }) => {
      const s = await reader.get(member, number);
      const place = [GOVERNORATES[s.governorate], s.areaName, s.address].filter(Boolean);
      const about = facts("بيانات الشحنة", [
        ["الحالة", s.title],
        ["رقم الوصل", s.reference],
        ["المتجر", s.storeName],
        ["قناة البيع", s.channelName],
        ["عدد القطع", s.pieces],
        ["مناولة الطرد", parcelHandling(s)],
        ["الزبون", s.recipientName],
        ["الهاتف", s.recipientPhone],
        ["العنوان", place.join("، ")],
        ["يدفع الزبون (د.ع)", s.codAmount],
        ...(s.fee === null
          ? []
          : ([
              ["أجرة التوصيل (د.ع)", s.fee],
              ["الصافي لك (د.ع)", s.net],
            ] as const)),
        ["قيمة البضاعة (د.ع)", s.declaredValue],
        ["البضاعة", s.description],
        ["ملاحظة للمندوب", s.notes],
      ]);
      return {
        title: `شحنة ${number}`,
        sheets: [about, sheet("ما حدث للشحنة", STEPS, s.steps)],
      };
    },
  });
}
