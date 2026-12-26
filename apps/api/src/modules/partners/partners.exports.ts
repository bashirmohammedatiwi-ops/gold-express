/** ملف تجار الشريك: قد يكونون مئات، والإدارة تراجعهم معه */
import { formatDateTime, idParam, PARTNER_LINK_LABELS, type PartnerLink } from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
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
