/** ملفات بوابة الشركة: شحناتها لمندوبيها، وبنود حسابها، وكشفنا لفترة، ومطابقته */
import {
  CARRIER_LINE_KINDS,
  type CarrierLine,
  carrierLinesQuery,
  formatDate,
  GOVERNORATES,
  idParam,
  ourStatementQuery,
  PORTAL_PLACES,
  PORTAL_SAYINGS,
  PORTAL_VIEWS,
  type PortalParcel,
  portalParcelsQuery,
  reconcileRowsQuery,
  SIDE_STATES,
  WORDS_TO_THEM,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import type { CarrierExporter } from "../../exports/carrier-exporter.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { App } from "../../http/module.ts";
import {
  reconciliationContent,
  reconciliationsContent,
  statementContent,
} from "../carriers/reconciliation/reconciliation.exports.ts";
import type { PortalAccounts } from "./portal-account.ts";
import { parcelsOf } from "./portal-parcels.ts";

const PARCELS: Column<PortalParcel>[] = [
  { label: "الشحنة", kind: "code", value: ({ number }) => number },
  { label: "أين هي", value: ({ place }) => PORTAL_PLACES[place] },
  { label: "الزبون", value: ({ customer }) => customer?.name ?? null },
  { label: "رقم الموبايل", kind: "code", value: ({ customer }) => customer?.phone ?? null },
  { label: "رقم ثانٍ", kind: "code", value: ({ customer }) => customer?.phone2 ?? null },
  { label: "المحافظة", value: ({ governorate }) => GOVERNORATES[governorate] },
  { label: "المنطقة", value: ({ areaName }) => areaName },
  { label: "العنوان", width: 34, value: ({ customer }) => customer?.address ?? null },
  { label: "المبلغ (د.ع)", kind: "number", total: true, value: ({ cod }) => cod },
  { label: "القطع", kind: "number", total: true, value: ({ pieces }) => pieces },
  { label: "البضاعة", value: ({ customer }) => customer?.goods ?? null, excelOnly: true },
  { label: "ملاحظة", width: 28, value: ({ customer }) => customer?.notes ?? null },
  { label: "آخر خبر", value: ({ said }) => said && PORTAL_SAYINGS[said.saying] },
  { label: "أُجّلت إلى", value: ({ postponedTo }) => postponedTo && formatDate(postponedTo) },
  {
    label: "انتهت بـ",
    value: ({ place, state }) => (place === "ended" ? SIDE_STATES[state] : null),
  },
];
/** بعلامة الشاشة نفسها: الموجب عليكم */
const LINES: Column<CarrierLine>[] = [
  { label: "الشحنة", kind: "code", value: ({ number }) => number },
  { label: "البند", value: ({ kind }) => CARRIER_LINE_KINDS[kind] },
  { label: "قبضتم (د.ع)", kind: "number", total: true, value: ({ cash }) => cash },
  { label: "أجرتكم (د.ع)", kind: "number", total: true, value: ({ fee }) => fee },
  { label: "عليكم (د.ع)", kind: "number", total: true, value: ({ amount }) => amount },
  { label: "رقم التسوية", kind: "number", value: ({ settlementId }) => settlementId },
  { label: "الوقت", kind: "moment", value: ({ at }) => at },
];
const LINE_FILTERS = {
  open: "لم تُسوَّ بعد",
  disputed: "مبلغها موقوف",
  settled: "دخلت تسوية",
} as const;

export function carrierPortalExports(
  app: App,
  exporter: CarrierExporter,
  db: Db,
  accounts: PortalAccounts,
): void {
  exporter.route(app, {
    ...{ name: "portal-parcels", hasCustomers: true },
    query: portalParcelsQuery.omit({ cursor: true }),
    read: async (user, query, maxRows) => {
      const { items, nextCursor } = await db.asCarrier(user, (tx) => parcelsOf(tx, query, maxRows));
      return {
        title: `شحنات ${user.carrierName}: ${PORTAL_VIEWS[query.view]}`,
        sheets: [sheet("الشحنات", PARCELS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "portal-lines",
    query: carrierLinesQuery.omit({ cursor: true }),
    read: async (user, query, maxRows) => {
      const { items, nextCursor } = await accounts.lines(user, query, maxRows);
      return {
        title: `حساب ${user.carrierName}: ${LINE_FILTERS[query.filter]}`,
        sheets: [sheet("البنود", LINES, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    ...{ name: "portal-statement", query: ourStatementQuery },
    read: async (user, period) =>
      statementContent(user.carrierName, period, await accounts.statement(user, period)),
  });
  exporter.route(app, {
    ...{ name: "portal-reconciliations", query: z.object({}) },
    read: async (user, _, maxRows) => {
      const { items, nextCursor } = await accounts.reconciliations(user, undefined, maxRows);
      return reconciliationsContent(items, nextCursor === null, WORDS_TO_THEM);
    },
  });
  exporter.route(app, {
    name: "portal-reconciliation",
    query: reconcileRowsQuery.omit({ cursor: true }).extend(idParam.shape),
    read: async (user, { id, ...query }, maxRows) =>
      reconciliationContent(
        await accounts.reconciliation(user, id),
        await accounts.rows(user, id, query, maxRows),
        WORDS_TO_THEM,
      ),
  });
}
