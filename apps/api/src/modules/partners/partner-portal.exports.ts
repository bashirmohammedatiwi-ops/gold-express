/** ملفات الشريك من بوابته: تجاره، وطلبات واحد منهم وماله، وعمولته */
import {
  COMMISSION_STATE_LABELS,
  type CommissionTerms,
  commissionText,
  idParam,
  merchantOrdersQuery,
  OWN_MERCHANT_VIEWS,
  type OwnMerchant,
  ownDueListQuery,
  ownMerchantListQuery,
  PARTNER_LINK_LABELS,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import { PLACED } from "../merchant-money/merchant-money.exports.ts";
import { LIST } from "../merchant-shipments/merchant-shipments.exports.ts";
import type { PartnerPortal } from "./partner-portal.service.ts";
import { COMMISSION_MONTHS } from "./partners.exports.ts";

const MERCHANTS: Column<OwnMerchant>[] = [
  { label: "التاجر", width: 28, value: ({ name }) => name },
  { label: "رقمه عندك", kind: "code", width: 18, value: ({ reference }) => reference },
  { label: "الحالة", width: 20, value: ({ status }) => PARTNER_LINK_LABELS[status] },
  { label: "منذ", kind: "moment", value: ({ askedAt }) => askedAt },
  { label: "طلبات جارية", kind: "number", value: ({ running }) => running, total: true },
  { label: "لم يُدفع بعد (د.ع)", kind: "number", value: ({ due }) => due, total: true },
  {
    label: "يستلم ماله",
    value: ({ isPaidToPartner }) => (isPaidToPartner ? "أنت" : "التاجر"),
  },
];
const TERMS: Column<CommissionTerms>[] = [
  { label: "العمولة", width: 28, value: ({ way, value }) => commissionText(way, value) },
  { label: "الحالة", value: ({ state }) => COMMISSION_STATE_LABELS[state] },
  { label: "تبدأ", kind: "moment", value: ({ startsAt }) => startsAt },
  { label: "تنتهي", kind: "moment", value: ({ endsAt }) => endsAt },
];

export function partnerPortalExports(
  app: App,
  exporter: MemberExporter,
  portal: PartnerPortal,
): void {
  exporter.route(app, {
    name: "partner-shops",
    powers: ["shipments.read", "money.use"],
    query: ownMerchantListQuery.omit({ cursor: true }),
    read: async (member, query, maxRows) => {
      const { items, nextCursor } = await portal.merchants(member, query, maxRows);
      return {
        title: `تجارك: ${query.q ?? OWN_MERCHANT_VIEWS[query.view]}`,
        sheets: [sheet("التجار", MERCHANTS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "partner-shop-shipments",
    powers: ["shipments.read"],
    hasCustomers: true,
    query: idParam.extend(merchantOrdersQuery.omit({ cursor: true }).shape),
    read: async (member, { id, ...query }, maxRows) => {
      const { merchant } = await portal.merchant(member, id);
      const { items, nextCursor } = await portal.orders(member, id, query, maxRows);
      return {
        title: `شحنات ${merchant.name}`,
        sheets: [sheet("الشحنات", LIST, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "partner-shop-money",
    powers: ["money.use"],
    hasCustomers: true,
    query: idParam.extend(ownDueListQuery.pick({ place: true }).shape),
    read: async (member, { id, place }, maxRows) => {
      const { merchant } = await portal.merchant(member, id);
      const { items, nextCursor } = await portal.dues(member, id, { place }, maxRows);
      return {
        title: `مال ${merchant.name}`,
        sheets: [sheet("الشحنات", PLACED, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "my-commission",
    powers: ["money.use"],
    query: z.object({}),
    read: async (member) => {
      const { commission } = await portal.overview(member);
      return {
        title: "عمولتك",
        sheets: [
          sheet("الأشهر", COMMISSION_MONTHS, commission?.months ?? []),
          sheet("الاتفاقات", TERMS, commission?.terms ?? []),
        ],
      };
    },
  });
}
