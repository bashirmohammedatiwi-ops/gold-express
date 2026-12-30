/** ملفات عمل التاجر: أسعاره، وزبائنه، وتقرير أيامه */
import {
  formatDate,
  GOVERNORATES,
  ORDERS_ARRIVED_LABEL,
  type OwnBusinessReport,
  type OwnCustomer,
  type OwnPrices,
  ownBusinessReportQuery,
  ownCustomerListQuery,
  ownPricesQuery,
  ZONE_NAMES,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import type { PhoneMarks } from "../customers/phone-marks.ts";
import { ownCustomers } from "./own-customer-list.ts";
import { ownPrices } from "./own-prices.ts";
import { ownReport } from "./own-report.ts";

interface PriceRow {
  governorate: string;
  place: string;
  fee: number;
  returnFee: number;
  isAgreed: boolean;
}
const PRICES: Column<PriceRow>[] = [
  { label: "المحافظة", width: 14, value: (p) => p.governorate },
  { label: "المكان", width: 24, value: (p) => p.place },
  { label: "أجرة التوصيل (د.ع)", kind: "number", width: 18, value: (p) => p.fee },
  { label: "أجرة الراجع (د.ع)", kind: "number", width: 18, value: (p) => p.returnFee },
  { label: "سعر متفق عليه", value: (p) => (p.isAgreed ? "نعم" : "لا") },
];
/** كل مكان في سطر، والمناطق المختلفة تحت محافظتها */
const priceRows = ({ governorates }: OwnPrices): PriceRow[] =>
  governorates.flatMap(({ governorate, center, outskirts, areas }) =>
    [
      { place: ZONE_NAMES.center, price: center },
      { place: ZONE_NAMES.outskirts, price: outskirts },
      ...areas.map(({ name, ...price }) => ({ place: name, price })),
    ].flatMap(({ place, price }) =>
      price ? [{ governorate: GOVERNORATES[governorate], place, ...price }] : [],
    ),
  );

const CUSTOMERS: Column<OwnCustomer>[] = [
  { label: "الزبون", width: 24, value: (c) => c.name },
  { label: "الهاتف", kind: "code", value: (c) => c.phone },
  { label: "المحافظة", width: 12, value: (c) => GOVERNORATES[c.governorate] },
  { label: "المنطقة", width: 15, value: (c) => c.areaName },
  { label: "طلباته", kind: "number", value: (c) => c.orders },
  { label: "وصلت", kind: "number", value: (c) => c.arrived },
  { label: "رجعت", kind: "number", value: (c) => c.returned },
  { label: "آخر طلب", kind: "moment", value: (c) => c.lastAt },
  { label: "رقمه", kind: "code", value: (c) => c.lastNumber, excelOnly: true },
];

type Counts = Pick<OwnBusinessReport, "created" | "arrived" | "returned">;
const COUNTS: Column<Counts>[] = [
  { label: "أُضيفت", kind: "number", value: (r) => r.created, total: true },
  { label: "وصلت", kind: "number", value: (r) => r.arrived, total: true },
  { label: "رجعت", kind: "number", value: (r) => r.returned, total: true },
];
const GOVERNORATE_ROWS: Column<OwnBusinessReport["governorates"][number]>[] = [
  { label: "المحافظة", value: (r) => GOVERNORATES[r.governorate] },
  ...COUNTS,
];
const STORE_ROWS: Column<OwnBusinessReport["stores"][number]>[] = [
  { label: "المتجر", width: 24, value: (r) => r.storeName ?? "بلا متجر" },
  ...COUNTS,
];
const CHANNEL_ROWS: Column<OwnBusinessReport["channels"][number]>[] = [
  { label: "قناة البيع", width: 20, value: (r) => r.channelName ?? "غير محدد" },
  { label: "المتجر", width: 16, value: (r) => r.storeName },
  ...COUNTS,
  { label: "القطع", kind: "number", value: (r) => r.pieces, total: true },
  { label: "التحصيل (د.ع)", kind: "number", value: (r) => r.collected, total: true },
];
const REASONS: Column<OwnBusinessReport["reasons"][number]>[] = [
  { label: "لماذا رجعت", width: 26, value: (r) => r.text },
  { label: "العدد", kind: "number", value: (r) => r.count, total: true },
];

export function merchantBusinessExports(
  app: App,
  exporter: MemberExporter,
  { db, marks }: { db: Db; marks: PhoneMarks },
): void {
  exporter.route(app, {
    name: "my-prices",
    powers: ["fee.read"],
    query: ownPricesQuery,
    read: async (member, { storeId }) => {
      const prices = await ownPrices(db, member, storeId);
      const title = `أسعار التوصيل${prices.storeName ? `: ${prices.storeName}` : ""}`;
      return { title, sheets: [sheet("الأسعار", PRICES, priceRows(prices))] };
    },
  });
  exporter.route(app, {
    name: "my-customers",
    powers: ["shipments.read"],
    hasCustomers: true,
    query: ownCustomerListQuery.omit({ cursor: true }),
    read: async (member, query, maxRows) => {
      const { items, nextCursor } = await ownCustomers(db, marks, member, query, maxRows);
      return {
        title: query.q ? `زبائني: ${query.q}` : "زبائني",
        ...{ sheets: [sheet("الزبائن", CUSTOMERS, items)], complete: nextCursor === null },
      };
    },
  });
  exporter.route(app, {
    name: "my-report",
    powers: ["shipments.read"],
    query: ownBusinessReportQuery,
    read: async (member, query) => {
      const report = await ownReport(db, member, query);
      const { fees, net, stores } = report;
      return {
        title: `تقرير ${formatDate(query.from)} إلى ${formatDate(query.to)}`,
        sheets: [
          facts("الأرقام", [
            ["طلبات أُضيفت", report.created],
            ["وصلت", report.arrived],
            ["رجعت أو في الطريق إليك", report.returned],
            ["لم تنتهِ بعد", report.running],
            ["ملغاة", report.cancelled],
            ["مفقودة أو تالفة", report.lost],
            [ORDERS_ARRIVED_LABEL, report.arrivedPerHundred],
            ["دفعه الزبائن (د.ع)", report.collected],
            ["أجرة ما وصل (د.ع)", fees],
            ["الصافي مما وصل (د.ع)", net],
          ]),
          sheet("لماذا رجعت", REASONS, report.reasons),
          sheet("المحافظات", GOVERNORATE_ROWS, report.governorates),
          sheet("قنوات البيع", CHANNEL_ROWS, report.channels),
          ...(stores.length > 1 ? [sheet("المتاجر", STORE_ROWS, stores)] : []),
        ],
      };
    },
  });
}
