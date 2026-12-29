/** ملف لكل تقرير باسمه، بأعمدة شاشته وأيامها ومكانها */
import {
  ARRIVED_SHARE_LABEL,
  arrivedShare,
  DATE_BASES,
  formatShare,
  OUTCOMES,
  OUTCOMES_BY,
  type OutcomesReportQuery,
  type OutcomesRow,
  outcomesOn,
  outcomesReportQuery,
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
import { outcomesReport } from "./outcomes.ts";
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

/** كل صفوف التقرير في الملف، لا صفحة الشاشة وحدها */
const EVERY_ROW = 1_000_000;

const outcomeColumns = ({ by, basis }: OutcomesReportQuery): Column<OutcomesRow>[] => [
  { label: OUTCOMES_BY[by], width: 24, value: (r) => r.name },
  ...(by === "store" ? [{ label: "التاجر", width: 24, value: (r: OutcomesRow) => r.note }] : []),
  { label: "كل الشحنات", kind: "number", value: (r) => r.total, total: true },
  ...outcomesOn(basis).map(
    (code): Column<OutcomesRow> => ({
      ...{ label: OUTCOMES[code], kind: "number", total: true },
      value: (r) => r[code],
    }),
  ),
  { label: ARRIVED_SHARE_LABEL, value: (r) => formatShare(arrivedShare(r)) },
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
  exporter.route(app, {
    ...reportFile("outcomes"),
    query: outcomesReportQuery,
    filters: (query) => [
      ...periodFilters(query),
      ["تُعدّ", DATE_BASES[query.basis].said],
      ["حسب", OUTCOMES_BY[query.by]],
    ],
    read: async (actor, query) => ({
      title: REPORTS.outcomes.label,
      sheets: [
        sheet(
          OUTCOMES_BY[query.by],
          outcomeColumns(query),
          (await outcomesReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
}
