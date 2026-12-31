/** ملفات شركات التوصيل: القائمة والملف والبنود، وقائمة التسليم التي يوقعها مندوب الشركة */
import {
  CARRIER_BATCH_STATUSES_TEXT,
  CARRIER_LINE_FILTERS,
  CARRIER_LINE_KINDS,
  CARRIER_LINKS,
  CARRIER_PARCEL_FILTERS,
  CARRIER_PARCEL_STATUSES,
  CARRIER_PAY_WAYS,
  CARRIER_STATES,
  type CarrierBatchParcel,
  type CarrierFile,
  type CarrierLine,
  type CarrierParcel,
  type CarrierPrice,
  type CarrierRow,
  type CarrierSettlement,
  carrierLinesQuery,
  carrierParcelsQuery,
  formatDateTime,
  GOVERNORATES,
  idParam,
  STATUS_LABELS,
} from "@dahab/shared";
import { z } from "zod";
import { BLANK, type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { SEES, SEES_ACCOUNT } from "./carrier-rights.ts";
import type { CarrierServices } from "./carriers.routes.ts";

const ROWS: Column<CarrierRow>[] = [
  { label: "الشركة", width: 24, value: ({ name }) => name },
  { label: "حالها", value: ({ state }) => CARRIER_STATES[state] },
  { label: "بعهدتها", kind: "number", total: true, value: ({ held }) => held },
  { label: "بلا خبر منذ يوم", kind: "number", total: true, value: ({ silent }) => silent },
  { label: "الصافي لنا (د.ع)", kind: "number", total: true, value: ({ net }) => net },
  { label: "من حد دينها (د.ع)", kind: "number", value: ({ exposure }) => exposure },
  { label: "حد دينها (د.ع)", kind: "number", value: ({ debtCeiling }) => debtCeiling },
  { label: "ربط نظامها", value: ({ link }) => CARRIER_LINKS[link].label },
];
const PRICES: Column<CarrierPrice>[] = [
  { label: "المحافظة", value: ({ governorate }) => GOVERNORATES[governorate] },
  { label: "المركز (د.ع)", kind: "number", value: ({ centerFee }) => centerFee },
  { label: "الأطراف (د.ع)", kind: "number", value: ({ edgeFee }) => edgeFee },
  { label: "الراجع (د.ع)", kind: "number", value: ({ returnFee }) => returnFee },
  { label: "تُختار تلقائياً", value: ({ isRouted }) => (isRouted ? "نعم" : "لا") },
];
const LINES: Column<CarrierLine>[] = [
  { label: "التاريخ", kind: "moment", value: ({ at }) => at },
  { label: "الشحنة", kind: "code", value: ({ number }) => number },
  { label: "البند", value: ({ kind }) => CARRIER_LINE_KINDS[kind] },
  { label: "قبضت (د.ع)", kind: "number", total: true, value: ({ cash }) => cash },
  { label: "أجرتها (د.ع)", kind: "number", total: true, value: ({ fee }) => fee },
  { label: "عليها (د.ع)", kind: "number", total: true, value: ({ amount }) => amount },
  { label: "المبلغ كما قالت (د.ع)", kind: "number", value: ({ saidCash }) => saidCash },
  { label: "التسوية", kind: "number", value: ({ settlementId }) => settlementId },
];
const PARCELS: Column<CarrierParcel>[] = [
  { label: "الشحنة", kind: "code", value: ({ number }) => number },
  { label: "رقمها عند الشركة", kind: "code", value: ({ theirNumber }) => theirNumber },
  { label: "الزبون", width: 22, value: ({ recipientName }) => recipientName },
  { label: "المنطقة", value: ({ areaName }) => areaName },
  { label: "المبلغ (د.ع)", kind: "number", total: true, value: ({ codAmount }) => codAmount },
  { label: "الحالة", value: ({ status }) => STATUS_LABELS[status] },
  { label: "الفرع", value: ({ branchName }) => branchName, excelOnly: true },
  { label: "استلمتها", kind: "moment", value: ({ confirmedAt }) => confirmedAt, excelOnly: true },
  { label: "آخر خبر", kind: "moment", value: ({ heardAt }) => heardAt },
];
const LISTED: Column<CarrierBatchParcel>[] = [
  { label: "الشحنة", kind: "code", value: ({ number }) => number },
  { label: "رقمها عند الشركة", kind: "code", value: ({ theirNumber }) => theirNumber },
  { label: "الزبون", width: 24, value: ({ recipientName }) => recipientName },
  { label: "المنطقة", value: ({ areaName }) => areaName },
  { label: "المبلغ (د.ع)", kind: "number", total: true, value: ({ codAmount }) => codAmount },
  { label: "الحالة", value: ({ status }) => CARRIER_PARCEL_STATUSES[status] },
];
const SETTLEMENTS: Column<CarrierSettlement>[] = [
  { label: "الرقم", kind: "number", value: ({ id }) => id },
  { label: "التاريخ", kind: "moment", value: ({ at }) => at },
  { label: "كان عليها (د.ع)", kind: "number", total: true, value: ({ theyOwe }) => theyOwe },
  { label: "كان لها (د.ع)", kind: "number", total: true, value: ({ weOwe }) => weOwe },
  { label: "كيف دُفع", value: ({ way, payoutId }) => howPaid(way, payoutId) },
  { label: "رقم الحوالة", kind: "code", value: ({ reference }) => reference },
  { label: "سوّاها", value: ({ byName }) => byName },
];

function howPaid(way: CarrierSettlement["way"], payoutId: number | null): string | null {
  if (way) return CARRIER_PAY_WAYS[way];
  return payoutId === null ? "تساوى الحسابان" : `دفعة لها رقم ${payoutId}`;
}

const account = ({ money, performance, check, ...file }: CarrierFile) =>
  facts("الملف", [
    ["حالها", CARRIER_STATES[file.state]],
    ["الهاتف", file.phone],
    ["فرعها عندنا", file.branchName],
    ["ربط نظامها", CARRIER_LINKS[file.link].label],
    ["بعهدتها", file.held],
    ["قبضت لنا (د.ع)", money?.theirCash ?? null],
    ["أجرتها منه (د.ع)", money?.theirFee ?? null],
    ["قبضنا لها (د.ع)", money?.ourCash ?? null],
    ["أجرتنا منه (د.ع)", money?.ourFee ?? null],
    ["الصافي لنا (د.ع)", file.net],
    ["حد دينها (د.ع)", file.debtCeiling],
    ["انتهى عندها في 30 يوماً", performance.finished],
    ["سلّمت منه", performance.delivered],
    ["آخر فحص مع نظامها", check?.day ?? null],
    ["فروق آخر فحص", check?.differences.length ?? null],
  ]);

export function carrierExports(
  app: App,
  exporter: Exporter,
  { carriers, work, parcels, account: money }: CarrierServices,
): void {
  const about = ({ id }: { id: number }) => ["الشركة", named("merchant", id)] as const;
  exporter.route(app, {
    name: "carriers",
    permissions: SEES,
    query: z.object({}),
    read: async (actor) => ({
      title: "شركات التوصيل",
      sheets: [sheet("الشركات", ROWS, (await carriers.list(actor)).items)],
      complete: true,
    }),
  });
  exporter.route(app, {
    ...{ name: "carrier", permissions: SEES, query: idParam },
    filters: (query) => [about(query)],
    read: async (actor, { id }) => {
      const file = await carriers.file(actor, id);
      const prices = file.prices.length > 0 ? [sheet("أسعارها", PRICES, file.prices)] : [];
      return { title: file.name, sheets: [account(file), ...prices], complete: true };
    },
  });
  exporter.route(app, {
    name: "carrier-lines",
    permissions: SEES_ACCOUNT,
    query: carrierLinesQuery.omit({ cursor: true }).extend(idParam.shape),
    filters: (query) => [about(query), ["البنود", CARRIER_LINE_FILTERS[query.filter]]],
    read: async (actor, { id, ...query }, maxRows) => {
      const { items, nextCursor } = await money.lines(actor, id, query, maxRows);
      return {
        title: "حساب شركة توصيل",
        sheets: [sheet("البنود", LINES, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "carrier-parcels",
    permissions: ["shipments.store", "shipments.follow_up", "partners.write"],
    query: carrierParcelsQuery.omit({ cursor: true }).extend(idParam.shape),
    filters: (query) => [about(query), ["الشحنات", CARRIER_PARCEL_FILTERS[query.filter]]],
    read: async (actor, { id, ...query }, maxRows) => {
      const { items, nextCursor } = await parcels.list(actor, id, query, maxRows);
      return {
        title: "شحنات عند شركة توصيل",
        sheets: [sheet("الشحنات", PARCELS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "carrier-settlements",
    permissions: SEES_ACCOUNT,
    query: idParam,
    filters: (query) => [about(query)],
    read: async (actor, { id }, maxRows) => {
      const { items } = await money.settlements(actor, id, maxRows);
      return {
        title: "تسويات شركة توصيل",
        sheets: [sheet("التسويات", SETTLEMENTS, items)],
        complete: items.length < maxRows,
      };
    },
  });
  // تُطبع نسختين وتُوقّع، ويُعمل بها إذا تعطل نظام الشركة
  exporter.route(app, {
    name: "carrier-batch",
    permissions: ["shipments.store"],
    query: idParam,
    read: async (actor, { id }) => {
      const batch = await work.batch(actor, id);
      return {
        title: `قائمة تسليم إلى ${batch.carrierName}، رقم ${id}`,
        sheets: [
          facts("القائمة", [
            ["عدد الشحنات", batch.parcels.length],
            ["الحالة", CARRIER_BATCH_STATUSES_TEXT[batch.status]],
            ["الفرع", batch.branchName],
            ["سلّمها", batch.openedByName],
            ["استلمها من الشركة", batch.receiverName],
            ["وقت التسليم", batch.givenAt && formatDateTime(batch.givenAt)],
            ["توقيع من سلّم", BLANK],
            ["توقيع مندوب الشركة", BLANK],
          ]),
          sheet("الشحنات", LISTED, batch.parcels),
        ],
        complete: true,
      };
    },
  });
}
