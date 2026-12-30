/** ملفات تقارير الشحنات: ملف لكل تقرير باسمه، بأعمدة شاشته وأيامها ومكانها */
import {
  ARRIVED_SHARE_LABEL,
  ATTEMPT_SUCCESS_LABEL,
  addDays,
  arrivedShare,
  attemptSuccess,
  DATE_BASES,
  dayOfText,
  ENTERED_BY,
  ENTRY_SOURCE_LABELS,
  ENTRY_SOURCES,
  type EnteredReportQuery,
  type EnteredRow,
  enteredReportQuery,
  formatDate,
  formatShare,
  GOVERNORATES,
  type MapReport,
  OUTCOMES,
  OUTCOMES_BY,
  type OutcomesReportQuery,
  type OutcomesRow,
  outcomesOn,
  outcomesReportQuery,
  periodSaid,
  REPORTS,
  type RepeatedRow,
  type ReportName,
  type ReportQuery,
  repeatedReportQuery,
  reportPlaceQuery,
  reportQuery,
  STATUS_LABELS,
  STUCK_BY,
  STUCK_LABELS,
  type StagesRow,
  type StuckBy,
  type StuckCounts,
  type StuckRow,
  stuckReportQuery,
  TODAY_PROGRESS_LABEL,
  todayProgress,
  WORK_STAGES,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { type Filter, named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { dailyReport } from "./daily.ts";
import { enteredReport } from "./entered.ts";
import { outcomesReport } from "./outcomes.ts";
import { repeatedReport } from "./repeated.ts";
import { placeFilters } from "./report-places.ts";
import { stagesReport } from "./stages.ts";
import { stuckReport } from "./stuck.ts";
import { mapReport } from "./work-map.ts";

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

/** عمود لكل يوم في Excel وحده، فالورقة المطبوعة لا تتسع لشهر */
export const dayColumns = <Row extends { days: number[] }>(
  from: string,
  length: number,
): Column<Row>[] =>
  Array.from({ length }, (_, day) => ({
    ...{ label: addDays(from, day), kind: "number", total: true, excelOnly: true },
    value: (r) => r.days[day] ?? 0,
  }));

/** كل صفوف التقرير في الملف، لا صفحة الشاشة وحدها */
export const EVERY_ROW = 1_000_000;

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

const enteredColumns = ({ by, from }: EnteredReportQuery, days = 0): Column<EnteredRow>[] => [
  {
    ...{ label: ENTERED_BY[by], width: 24 },
    value: (r) => (by === "day" ? formatDate(dayOfText(r.name)) : r.name),
  },
  { label: "كل ما دخل", kind: "number", value: (r) => r.total, total: true },
  ...ENTRY_SOURCES.map(
    (source): Column<EnteredRow> => ({
      ...{ label: ENTRY_SOURCE_LABELS[source], kind: "number", total: true },
      value: (r) => r[source],
    }),
  ),
  { label: "لم تدخل المخزن", kind: "number", value: (r) => r.notStored, total: true },
  ...dayColumns<EnteredRow>(from, days),
];

const stuckColumns = (by: StuckBy): Column<StuckRow>[] => [
  { label: STUCK_BY[by], width: 24, value: (r) => r.name },
  ...(Object.entries(STUCK_LABELS) as [keyof StuckCounts, string][]).map(
    ([field, label]): Column<StuckRow> => ({
      ...{ label, kind: "number", total: true },
      value: (r) => r[field],
    }),
  ),
];

const PILE: Column<MapReport["total"]>[] = [
  { label: "الشحنات", kind: "number", value: (r) => r.count, total: true },
  { label: "منها متأخرة", kind: "number", value: (r) => r.late, total: true },
];
const MAP_STAGES: Column<MapReport["stages"][number]>[] = [
  { label: "المرحلة", width: 26, value: (r) => WORK_STAGES[r.stage].label },
  { label: "الدور على", width: 40, value: (r) => WORK_STAGES[r.stage].turn },
  ...PILE,
];
const MAP_BRANCHES: Column<MapReport["branches"][number]>[] = [
  { label: "الفرع", width: 24, value: (r) => r.name },
  ...PILE,
  { label: "أكثر ما يتأخر فيه", width: 26, value: (r) => r.stage && WORK_STAGES[r.stage].label },
];

const REPEATED: Column<RepeatedRow>[] = [
  { label: "التاجر", width: 24, value: (r) => r.merchantName },
  { label: "المتجر", width: 20, value: (r) => r.storeName },
  { label: "الزبون", width: 20, value: (r) => r.recipientName },
  { label: "هاتفه", width: 16, value: (r) => r.phone },
  { label: "المحافظة", width: 14, value: (r) => GOVERNORATES[r.governorate] },
  { label: "عدد الشحنات", kind: "number", value: (r) => r.count, total: true },
  { label: "لم تنته منها", kind: "number", value: (r) => r.open, total: true },
  { label: "آخر شحنة", width: 16, value: (r) => r.number },
];

export function reportExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    ...reportFile("map"),
    query: reportPlaceQuery,
    filters: placeFilters,
    read: async (actor, query) => {
      const { stages, branches } = await mapReport(db, actor, query, EVERY_ROW);
      return {
        title: REPORTS.map.label,
        sheets: [
          sheet("المراحل", MAP_STAGES, stages),
          ...(branches.length > 0 ? [sheet("الفروع", MAP_BRANCHES, branches)] : []),
        ],
      };
    },
  });
  exporter.route(app, {
    ...reportFile("daily"),
    query: reportQuery,
    filters: periodFilters,
    read: async (actor, query) => {
      const { items, total } = await dailyReport(db, actor, query);
      const rows = [...items, { day: null, ...total }];
      return {
        title: REPORTS.daily.label,
        sheets: [
          sheet(
            "الأيام",
            [
              { label: "اليوم", value: (r) => (r.day ? formatDate(r.day) : "المجموع") },
              { label: "المدخلات", kind: "number", value: (r) => r.created },
              { label: "خرجت", kind: "number", value: (r) => r.outForDelivery },
              { label: "سُلّمت منها", kind: "number", value: (r) => r.deliveredOfOut },
              { label: TODAY_PROGRESS_LABEL, value: (r) => formatShare(todayProgress(r)) },
              { label: "الناجح", kind: "number", value: (r) => r.delivered },
              { label: "منه بقرار المدير", kind: "number", value: (r) => r.forced },
              { label: "لم تنجح", kind: "number", value: (r) => r.failed },
              { label: "الراجع للتاجر", kind: "number", value: (r) => r.returned },
              { label: ATTEMPT_SUCCESS_LABEL, value: (r) => formatShare(attemptSuccess(r)) },
            ],
            rows,
          ),
        ],
      };
    },
  });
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
  exporter.route(app, {
    ...reportFile("stuck"),
    query: stuckReportQuery,
    filters: (query) => [...placeFilters(query), ["حسب", STUCK_BY[query.by]]],
    read: async (actor, query) => ({
      title: REPORTS.stuck.label,
      sheets: [
        sheet(
          STUCK_BY[query.by],
          stuckColumns(query.by),
          (await stuckReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
  exporter.route(app, {
    ...reportFile("entered"),
    query: enteredReportQuery,
    filters: (query) => [
      ...periodFilters(query),
      ["التاجر", named("merchant", query.merchantId)],
      ["من أدخلها", named("user", query.enteredBy)],
      ["حسب", ENTERED_BY[query.by]],
    ],
    read: async (actor, query) => {
      const { items } = await enteredReport(db, actor, { ...query, page: 1 }, EVERY_ROW);
      const columns = enteredColumns(query, items[0]?.days.length);
      return {
        title: REPORTS.entered.label,
        sheets: [sheet(ENTERED_BY[query.by], columns, items)],
      };
    },
  });
  exporter.route(app, {
    ...reportFile("repeated"),
    query: repeatedReportQuery,
    filters: periodFilters,
    read: async (actor, query) => ({
      title: REPORTS.repeated.label,
      sheets: [
        sheet(
          "الزبائن",
          REPEATED,
          (await repeatedReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
}
