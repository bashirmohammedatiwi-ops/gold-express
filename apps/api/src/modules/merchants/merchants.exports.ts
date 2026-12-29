/** ملفات التجار: القائمة، وملف تاجر واحد، وقائمة أسعاره التي تُرسل له */
import {
  dayOfText,
  formatDate,
  formatDateTime,
  GOVERNORATES,
  idText,
  type MERCHANT_STATES,
  type Merchant,
  type MerchantActivity,
  type MerchantPlaceRow,
  merchantListQuery,
  merchantPlacesQuery,
  PLACE_LACKS,
  PROFIT_PART_CODES,
  PROFIT_PARTS,
  type Store,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named, searched } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { zoneName } from "../areas/areas.service.ts";
import { merchantActivity } from "./merchant-activity.ts";
import type { MerchantPrice, MerchantsService } from "./merchants.service.ts";
import type { PlacesService } from "./places.service.ts";

const stateOf = ({ isActive }: { isActive: boolean }) => (isActive ? "فعال" : "متوقف");
const STATES: Record<(typeof MERCHANT_STATES)[number], string> = {
  active: "فعال",
  inactive: "متوقف",
  trusted: "موثوق",
  no_follow_up: "معفى من المتابعة",
};
const GENERAL_LIST = "السعر العام";

const LIST: Column<Merchant>[] = [
  { label: "التاجر", width: 26, value: (m) => m.name },
  { label: "الموبايل", kind: "code", value: (m) => m.phone },
  { label: "الفرع", width: 16, value: (m) => m.branchName },
  { label: "العنوان", width: 28, value: (m) => m.address },
  { label: "نوع البضاعة", value: (m) => m.goodsType },
  { label: "قائمة الأسعار", value: (m) => m.priceListName ?? GENERAL_LIST },
  {
    label: "فتح الطرد قبل الدفع",
    value: (m) => (m.allowOpen ? "يُسمح" : "لا يُسمح"),
    excelOnly: true,
  },
  { label: "الحالة", width: 10, value: (m) => (m.trustReason ? STATES.trusted : stateOf(m)) },
  { label: "سبب الإيقاف", value: (m) => m.stopReason, excelOnly: true },
  { label: "سبب الثقة", value: (m) => m.trustReason, excelOnly: true },
  { label: "سبب الإعفاء من المتابعة", value: (m) => m.noFollowUpReason, excelOnly: true },
];

const STORES: Column<Store>[] = [
  { label: "المتجر", value: (s) => s.name },
  { label: "يُستلم من فرع", value: (s) => s.branchName },
  { label: "العنوان", width: 30, value: (s) => s.address },
  { label: "الحالة", width: 10, value: stateOf },
];

const WEEKS: Column<MerchantActivity["weeks"][number]>[] = [
  { label: "من", value: (week) => formatDate(dayOfText(week.from)) },
  { label: "إلى", value: (week) => formatDate(dayOfText(week.to)) },
  { label: "أرسل", kind: "number", value: (week) => week.sent },
  { label: "رجع منها", kind: "number", value: (week) => week.returned },
];
const REASONS: Column<MerchantActivity["returns"]["reasons"][number]>[] = [
  { label: "السبب", width: 30, value: (reason) => reason.label },
  { label: "كم رجع", kind: "number", value: (reason) => reason.count },
];

const PRICES: Column<MerchantPrice>[] = [
  { label: "المحافظة", value: (p) => GOVERNORATES[p.governorate] },
  { label: "المنطقة", width: 30, value: (p) => p.areaName },
  { label: "الموقع", value: (p) => zoneName(p.isCenter) },
  { label: "أجرة التوصيل (د.ع)", kind: "number", width: 18, value: (p) => p.fee },
];

const PLACES: Column<MerchantPlaceRow>[] = [
  { label: "التاجر", width: 26, value: (p) => p.merchantName },
  { label: "المتجر", width: 22, value: (p) => p.storeName },
  { label: "الموبايل", kind: "code", value: (p) => p.phone },
  { label: "فرع الاستلام", width: 16, value: (p) => p.branchName },
  { label: "مندوب الاستلام", width: 20, value: (p) => p.courierName },
  { label: "آخر شحنة", kind: "moment", value: (p) => p.lastShipmentAt },
];

export function merchantExports(
  app: App,
  db: Db,
  exporter: Exporter,
  merchants: MerchantsService,
  places: PlacesService,
): void {
  exporter.route(app, {
    name: "merchant-places",
    permissions: ["merchants.read"],
    query: merchantPlacesQuery.omit({ cursor: true }),
    filters: (query) => [
      ["بحث", searched(query.q)],
      ["الفرع", named("branch", query.branchId)],
      ["ما ينقصها", query.lacks && PLACE_LACKS[query.lacks]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await places.list(actor, query, maxRows);
      return {
        title: "أماكن الاستلام",
        sheets: [sheet("أماكن الاستلام", PLACES, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "merchants",
    permissions: ["merchants.read"],
    query: merchantListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["بحث", searched(query.q)],
      ["الفرع", named("branch", query.branchId)],
      ["الحالة", query.status && STATES[query.status]],
      ["ينتظر الموافقة", query.pending && "ربطه بقائمة أسعار"],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await merchants.list(actor, query, maxRows);
      return {
        title: "التجار",
        sheets: [sheet("التجار", LIST, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "merchant",
    permissions: ["merchants.read"],
    query: z.object({ id: idText }),
    read: async (actor, { id }) => {
      const { stores, activity, pendingPriceList, ...merchant } = await merchants.file(actor, id);
      const { weeks, returns, profit } = await merchantActivity(db, actor, id);
      return {
        title: `ملف ${merchant.name}`,
        sheets: [
          facts("بيانات التاجر", [
            ["الموبايل", merchant.phone],
            ["الفرع", merchant.branchName],
            ["العنوان", merchant.address],
            ["نوع البضاعة", merchant.goodsType],
            ["قائمة الأسعار", merchant.priceListName ?? GENERAL_LIST],
            [
              "قائمة تنتظر الموافقة",
              pendingPriceList && (pendingPriceList.priceListName ?? GENERAL_LIST),
            ],
            ["فتح الطرد قبل الدفع", merchant.allowOpen ? "يُسمح" : "لا يُسمح"],
            ["الحالة", stateOf(merchant)],
            ["سبب الإيقاف", merchant.stopReason],
            ["موثوق، والسبب", merchant.trustReason],
            ["معفى من المتابعة، والسبب", merchant.noFollowUpReason],
            ["شحنات مفتوحة الآن", activity.open],
            ["أرسلها في 30 يوماً", activity.sent],
            ["منها سُلّمت", activity.delivered],
            ["ومنها رجعت له", activity.returned],
            ["آخر شحنة", activity.lastShipmentAt && formatDateTime(activity.lastShipmentAt)],
          ]),
          sheet("المتاجر", STORES, stores),
          sheet("عمله كل أسبوع", WEEKS, weeks),
          sheet("أسباب الراجع", REASONS, returns.reasons),
          ...(profit
            ? [
                facts("ربحنا منه في 12 أسبوعاً (د.ع)", [
                  ...PROFIT_PART_CODES.map((part): [string, number] => [
                    PROFIT_PARTS[part].label,
                    profit[part],
                  ]),
                  ["الربح", profit.profit],
                ]),
              ]
            : []),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "merchant-prices",
    permissions: ["prices.read"],
    query: z.object({ id: idText }),
    read: async (actor, { id }) => {
      const { name, prices } = await merchants.prices(actor, id);
      return { title: `أسعار ${name}`, sheets: [sheet("الأسعار", PRICES, prices)] };
    },
  });
}
