/** ملفات الاستلام والتسليم: القوائم، وكشف العد نفسه بمكان للتوقيع */
import {
  formatDateTime,
  HANDOVER_KINDS,
  HANDOVER_STATUSES,
  HANDOVER_VIEWS,
  type Handover,
  type HandoverItem,
  type HandoverRow,
  handoverListQuery,
  idParam,
  type OwnHandover,
  PICKUP_MISSES,
  PICKUP_PARTS,
  PICKUP_STATUSES,
  PICKUP_VIEWS,
  type Pickup,
  pickupListQuery,
  RETURN_FLAWS,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import type { Content } from "../../exports/definition.ts";
import { BLANK, type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import { listHandovers } from "./handover-view.ts";
import type { HandoversService } from "./handovers.service.ts";
import type { OwnHandoversService } from "./own-handovers.service.ts";
import { listPickups } from "./pickup-view.ts";
import { HANDOVER_READERS } from "./readers.ts";

const PICKUPS: Column<Pickup>[] = [
  { label: "التاجر", width: 22, value: (p) => p.merchantName },
  { label: "المتجر", value: (p) => p.storeName },
  { label: "الهاتف", kind: "code", value: (p) => p.merchantPhone },
  { label: "العنوان", width: 24, value: (p) => p.address },
  { label: "الموعد", width: 18, value: (p) => `${p.day} ${PICKUP_PARTS[p.part]}` },
  { label: "الشحنات", kind: "number", value: (p) => p.count },
  { label: "الحالة", value: (p) => (p.isLate ? "متأخر" : PICKUP_STATUSES[p.status]) },
  { label: "المندوب", value: (p) => p.courierName },
  { label: "آخر زيارة", value: (p) => p.missed && PICKUP_MISSES[p.missed], excelOnly: true },
  { label: "ملاحظة", value: (p) => p.note, excelOnly: true },
  { label: "الفرع", value: (p) => p.branchName, excelOnly: true },
  { label: "طلبه", value: (p) => p.askedByName, excelOnly: true },
  { label: "وقت الطلب", kind: "moment", value: (p) => p.askedAt, excelOnly: true },
];
const HANDOVERS: Column<HandoverRow>[] = [
  { label: "الكشف", kind: "number", value: (h) => h.id },
  { label: "النوع", value: (h) => HANDOVER_KINDS[h.kind] },
  { label: "التاجر", width: 22, value: (h) => h.merchantName },
  { label: "المتجر", value: (h) => h.storeName },
  { label: "المندوب", value: (h) => h.courierName },
  { label: "الشحنات", kind: "number", value: (h) => h.count },
  { label: "لم تصله", kind: "number", value: (h) => h.notReceived },
  { label: "فيها مشكلة", kind: "number", value: (h) => h.flawed },
  { label: "الحالة", value: (h) => HANDOVER_STATUSES[h.status] },
  { label: "أكده", value: confirmer },
  { label: "فُتح", kind: "moment", value: (h) => h.openedAt },
  { label: "انتهى", kind: "moment", value: (h) => h.endedAt, excelOnly: true },
  { label: "ملاحظة", value: (h) => h.note, excelOnly: true },
];
const ITEMS: Column<HandoverItem>[] = [
  { label: "رقم الشحنة", kind: "code", value: (i) => i.number },
  { label: "الزبون", width: 24, value: (i) => i.recipientName },
  { label: "المنطقة", value: (i) => i.areaName },
  { label: "المبلغ (د.ع)", kind: "number", value: (i) => i.codAmount },
  { label: "ملاحظة التاجر", width: 26, value: said },
];

function confirmer({ confirmedByName, byApp }: Pick<HandoverRow, "confirmedByName" | "byApp">) {
  return byApp === false ? `${confirmedByName}، بلا تطبيق` : confirmedByName;
}
function said({ flaw, note }: HandoverItem): string | null {
  return flaw && [RETURN_FLAWS[flaw], note].filter(Boolean).join("، ");
}

/** سند واحد للطرفين. قبل التأكيد يُطبع ويُوقّع، وبعده يُحفظ */
const paper = (h: Handover | OwnHandover, more: [string, string | null][]): Content => ({
  title: `${HANDOVER_KINDS[h.kind]}، كشف ${h.id}`,
  sheets: [
    facts("الكشف", [
      ["عدد الشحنات", h.count],
      ...more,
      ["المتجر", h.storeName],
      ["المندوب", h.courierName],
      ["أكده", confirmer(h)],
      ["توقيع التاجر", BLANK],
      ["توقيع من سلّم أو استلم", BLANK],
    ]),
    sheet("الشحنات", ITEMS, h.items),
  ],
});

export function handoverExports(
  app: App,
  exporter: Exporter,
  db: Db,
  handovers: HandoversService,
): void {
  exporter.route(app, {
    name: "pickups",
    permissions: [...HANDOVER_READERS],
    query: pickupListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", PICKUP_VIEWS[query.view]],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await listPickups(db, actor, query, maxRows);
      return {
        title: "طلبات الاستلام",
        sheets: [sheet("الطلبات", PICKUPS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "handovers",
    permissions: [...HANDOVER_READERS],
    query: handoverListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", HANDOVER_VIEWS[query.view]],
      ["النوع", query.kind && HANDOVER_KINDS[query.kind]],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await listHandovers(db, actor, query, maxRows);
      return {
        title: "كشوف العد مع التجار",
        sheets: [sheet("الكشوف", HANDOVERS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "handover",
    permissions: [...HANDOVER_READERS],
    query: idParam,
    filters: () => [],
    read: async (actor, { id }) => {
      const h = await handovers.get(actor, id);
      return paper(h, [
        ["التاجر", h.merchantName],
        ["الفرع", h.branchName],
        ["الحالة", HANDOVER_STATUSES[h.status]],
        ["فُتح", formatDateTime(h.openedAt)],
      ]);
    },
  });
}

export function ownHandoverExports(
  app: App,
  exporter: MemberExporter,
  own: OwnHandoversService,
): void {
  exporter.route(app, {
    name: "my-handover",
    powers: ["shipments.handover"],
    hasCustomers: true,
    query: idParam,
    read: async (member, { id }) => {
      const h = await own.get(member, id);
      return paper(h, [["الوقت", formatDateTime(h.at)]]);
    },
  });
}
