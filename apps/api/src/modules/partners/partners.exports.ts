/** ملف تجار الشريك: قد يكونون مئات، والإدارة تراجعهم معه */
import {
  COMMISSION_STATE_LABELS,
  type CommissionMonth,
  commissionText,
  formatDateTime,
  idParam,
  PARTNER_LINK_LABELS,
  type PartnerCommission,
  type PartnerLink,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { CommissionsService } from "./commissions.service.ts";
import type { PartnersService } from "./partners.service.ts";

const LINKS: Column<PartnerLink>[] = [
  { label: "التاجر", width: 28, value: ({ name }) => name },
  { label: "رقمه عند الشريك", kind: "code", width: 18, value: ({ reference }) => reference },
  { label: "الحالة", width: 20, value: ({ status }) => PARTNER_LINK_LABELS[status] },
  { label: "فتح حسابه", value: ({ isOpened }) => (isOpened ? "الشريك" : "صاحبه قبله") },
  {
    label: "يستلم ماله",
    value: ({ isPaidToPartner }) => (isPaidToPartner ? "الشريك" : "التاجر"),
  },
  { label: "منذ", value: ({ askedAt }) => formatDateTime(askedAt) },
];

export function partnerExports(app: App, exporter: Exporter, partners: PartnersService): void {
  exporter.route(app, {
    name: "partner-merchants",
    permissions: ["merchants.read"],
    query: idParam,
    filters: ({ id }) => [["الشريك", named("merchant", id)]],
    read: async (actor, { id }, maxRows) => {
      const { items, nextCursor } = await partners.links(actor, id, {}, maxRows);
      return {
        title: "تجار الشريك",
        sheets: [sheet("التجار", LINKS, items)],
        complete: nextCursor === null,
      };
    },
  });
}

const time = (at: string | null) => at && formatDateTime(at);
const COMMISSIONS: Column<PartnerCommission>[] = [
  { label: "العمولة", width: 28, value: ({ way, value }) => commissionText(way, value) },
  { label: "الحالة", value: ({ state }) => COMMISSION_STATE_LABELS[state] },
  { label: "تبدأ", value: ({ startsAt }) => time(startsAt) },
  { label: "تنتهي", value: ({ endsAt }) => time(endsAt) },
  { label: "على أي أساس", width: 30, value: ({ reason }) => reason },
  { label: "أعدّها", width: 20, value: ({ preparedByName }) => preparedByName },
  { label: "قررها", width: 20, value: ({ decidedByName }) => decidedByName },
];
export const COMMISSION_MONTHS: Column<CommissionMonth>[] = [
  { label: "الشهر", kind: "code", value: ({ month }) => month.slice(0, 7) },
  { label: "شحنات سُلّمت", kind: "number", value: ({ shipments }) => shipments },
  { label: "العمولة", kind: "number", value: ({ amount }) => amount },
];

export function commissionExports(
  app: App,
  exporter: Exporter,
  commissions: CommissionsService,
): void {
  exporter.route(app, {
    name: "partner-commissions",
    permissions: ["merchants.read"],
    query: idParam,
    filters: ({ id }) => [["الشريك", named("merchant", id)]],
    read: async (actor, { id }) => {
      const { items, months } = await commissions.list(actor, id);
      return {
        title: "عمولة الشريك",
        sheets: [
          sheet("الأشهر", COMMISSION_MONTHS, months),
          sheet("الاتفاقات", COMMISSIONS, items),
        ],
        complete: true,
      };
    },
  });
}
