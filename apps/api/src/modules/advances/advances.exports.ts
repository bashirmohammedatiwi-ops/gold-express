/** ملفات السلف: القائمة، وكشف سلفة واحدة بكل ما سُدد منها */
import {
  ADVANCE_EVENTS,
  ADVANCE_FULL_REASONS,
  ADVANCE_STATUSES,
  ADVANCE_VIEWS,
  type Advance,
  type AdvanceDetail,
  type AdvanceStatus,
  advanceListQuery,
  idParam,
  type Permission,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { AdvancesService } from "./advances.service.ts";

const COLUMNS: Column<Advance>[] = [
  { label: "الرقم", kind: "number", width: 10, value: (a) => a.id },
  { label: "التاجر", value: (a) => a.merchantName },
  { label: "الفرع", width: 14, value: (a) => a.branchName },
  { label: "الحالة", value: (a) => ADVANCE_STATUSES[a.status] },
  { label: "المبلغ (د.ع)", kind: "number", value: (a) => a.amount, total: true },
  { label: "سُدد (د.ع)", kind: "number", value: (a) => a.repaid, total: true },
  { label: "الباقي (د.ع)", kind: "number", value: (a) => a.remaining, total: true },
  { label: "طلبها", value: (a) => a.requestedByName },
  { label: "قررها", value: (a) => a.decidedByName },
  { label: "صُرفت", kind: "moment", value: (a) => a.paidAt },
  { label: "رأي الفرع", value: (a) => a.requestNote, excelOnly: true },
];
const EVENTS: Column<AdvanceDetail["events"][number]>[] = [
  { label: "متى", kind: "moment", value: (e) => e.at },
  { label: "ما حدث", value: (e) => ADVANCE_EVENTS[e.kind] },
  { label: "المبلغ (د.ع)", kind: "number", value: (e) => e.amount },
  { label: "من", value: (e) => e.actorName ?? "النظام" },
  { label: "ملاحظة", value: (e) => e.note },
];

const VOID: readonly AdvanceStatus[] = ["rejected", "lapsed"];

export function advanceExports(
  app: App,
  exporter: Exporter,
  service: AdvancesService,
  permissions: [Permission, ...Permission[]],
): void {
  exporter.route(app, {
    name: "advances",
    permissions,
    query: advanceListQuery.omit({ cursor: true }),
    filters: ({ view, branchId }) => [
      ["القائمة", ADVANCE_VIEWS[view].label],
      ["الفرع", named("branch", branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await service.list(actor, query, maxRows);
      return {
        title: "سلف التجار",
        sheets: [sheet("السلف", COLUMNS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "advance",
    kind: "document",
    permissions,
    query: idParam,
    filters: () => [],
    read: async (actor, { id }) => {
      const a = await service.get(actor, id);
      return {
        title: `سلفة ${a.merchantName} رقم ${a.id}`,
        stamp: VOID.includes(a.status) ? "ملغى" : a.paidAt === null ? "مسودة" : null,
        sheets: [
          facts("السلفة", [
            ["التاجر", a.merchantName],
            ["الفرع", a.branchName],
            ["الحالة", ADVANCE_STATUSES[a.status]],
            ["المبلغ (د.ع)", a.amount],
            ["سُدد (د.ع)", a.repaid],
            ["شُطب (د.ع)", a.writtenOff],
            ["الباقي (د.ع)", a.remaining],
            ["طلبها", a.requestedByName],
            ["رأي الفرع", a.requestNote],
            ["قررتها الإدارة", a.decidedByName],
            ["ملاحظة القرار", a.decisionNote],
            ["صرفها", a.paidByName],
            ["استلمها", a.receiverName],
            ["رقم السند", a.paper],
            ["سبب خصم كل ما يصير جاهزاً", a.fullReason && ADVANCE_FULL_REASONS[a.fullReason]],
          ]),
          sheet("ما حدث", EVENTS, a.events),
        ],
        complete: true,
      };
    },
  });
}
