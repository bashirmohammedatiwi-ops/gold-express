/** ملف التغييرات */
import {
  CHANGE_PLACES,
  CHANGE_STATUSES,
  CHANGE_TROUBLES,
  CHANGE_VIEWS,
  CHANGES,
  changeListQuery,
  type ShipmentChange,
  TICKET_ASKERS,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { CHANGE_READERS } from "./change-rules.ts";
import type { ChangeViewService } from "./change-view.service.ts";

const COLUMNS: Column<ShipmentChange>[] = [
  { label: "رقم الشحنة", kind: "code", value: (c) => c.number },
  { label: "التاجر", value: (c) => c.merchantName },
  { label: "ماذا يتغير", value: (c) => CHANGES[c.kind] },
  { label: "من", width: 24, value: (c) => c.before },
  { label: "إلى", width: 24, value: (c) => c.after },
  { label: "طلبه", value: (c) => TICKET_ASKERS[c.asker] },
  { label: "متى", kind: "moment", value: (c) => c.askedAt },
  { label: "الحالة", value: (c) => CHANGE_STATUSES[c.status] },
  { label: "أين الشحنة", value: (c) => c.holderName ?? CHANGE_PLACES[c.place] },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "المهلة", kind: "moment", value: (c) => c.dueAt },
  { label: "أجاب", value: (c) => c.answeredByName },
  { label: "وقت الجواب", kind: "moment", value: (c) => c.answeredAt, excelOnly: true },
  { label: "سبب التعذر", value: (c) => c.trouble && CHANGE_TROUBLES[c.trouble].label },
  { label: "سبب الطلب", value: (c) => c.reason, excelOnly: true },
  { label: "سجله", value: (c) => c.askedByName, excelOnly: true },
  { label: "قرره", value: (c) => c.decidedByName, excelOnly: true },
  { label: "القرار", value: (c) => c.decisionNote, excelOnly: true },
  { label: "ما قاله", value: (c) => c.answerNote, excelOnly: true },
];

export function changeExports(app: App, exporter: Exporter, changes: ChangeViewService): void {
  exporter.route(app, {
    name: "changes",
    kind: "customers",
    permissions: [...CHANGE_READERS],
    query: changeListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", CHANGE_VIEWS[query.view]],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await changes.list(actor, query, maxRows);
      return {
        title: "طلبات التغيير",
        sheets: [sheet("طلبات التغيير", COLUMNS, items)],
        complete: nextCursor === null,
      };
    },
  });
}
