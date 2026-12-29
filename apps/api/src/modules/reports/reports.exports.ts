/** ملف لكل تقرير باسمه، بأعمدة شاشته وأيامها ومكانها */
import {
  periodSaid,
  REPORTS,
  type ReportName,
  type ReportQuery,
  reportQuery,
  STATUS_LABELS,
  type StagesRow,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { Filter } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { placeFilters } from "./report-places.ts";
import { stagesReport } from "./stages.ts";

/** اسم الملف ومن ينزّله من سطر التقرير نفسه */
export const reportFile = (name: ReportName) => ({
  name: `report-${name}`,
  permissions: REPORTS[name].permissions,
});
export const periodFilters = (query: ReportQuery): Filter[] => [
  ["الأيام", periodSaid(query.from, query.to)],
  ...placeFilters(query),
];

const STAGES: Column<StagesRow>[] = [
  { label: "الفرع", value: (r) => r.name },
  { label: "الإقليم", width: 14, value: (r) => r.regionName },
  { label: STATUS_LABELS.new, kind: "number", value: (r) => r.fresh, total: true },
  { label: STATUS_LABELS.picked_up, kind: "number", value: (r) => r.pickedUp, total: true },
  { label: STATUS_LABELS.at_warehouse, kind: "number", value: (r) => r.atWarehouse, total: true },
  { label: STATUS_LABELS.in_transit, kind: "number", value: (r) => r.inTransit, total: true },
  {
    label: STATUS_LABELS.out_for_delivery,
    kind: "number",
    value: (r) => r.outForDelivery,
    total: true,
  },
  { label: "متأخرة", kind: "number", value: (r) => r.late, total: true },
  { label: "سُلّمت", kind: "number", value: (r) => r.delivered, total: true },
  { label: STATUS_LABELS.returned, kind: "number", value: (r) => r.returned, total: true },
];

export function reportExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    ...reportFile("stages"),
    query: reportQuery,
    filters: periodFilters,
    read: async (actor, query) => ({
      title: REPORTS.stages.label,
      sheets: [sheet("الفروع", STAGES, (await stagesReport(db, actor, query)).items)],
    }),
  });
}
