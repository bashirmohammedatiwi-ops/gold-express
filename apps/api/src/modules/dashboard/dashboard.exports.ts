/** ملفات اللوحات: ملخص اليوم، وجدول الفروع */
import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  type BranchBoard,
  type BranchCourier,
  branchBoardQuery,
  branchStateLabel,
  can,
  type DayFlow,
  formatDate,
  formatShare,
  newSystemOnly,
  type Overview,
  overviewQuery,
  TODAY_PROGRESS_LABEL,
  todayProgress,
} from "@dahab/shared";
import { type Cell, type Column, facts, type Sheet, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { type Filter, named, searched } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { DashboardService } from "./dashboard.service.ts";

const SHOWN = {
  all: undefined,
  late: "فيها شحنات متأخرة",
  unclosed: "لم ينتهِ يومها",
  headless: "بلا مدير",
  stopped: "متوقفة",
};

const FLOW: [label: string, value: (flow: DayFlow) => Cell][] = [
  ["شحنات جديدة", (flow) => flow.created],
  ["خرجت للتوصيل", (flow) => flow.outForDelivery],
  ["سُلّمت", (flow) => flow.delivered],
  ["منها بقرار مدير الفرع", (flow) => flow.forced],
  ["محاولات لم تنجح", (flow) => flow.failed],
  ["راجعة للتجار", (flow) => flow.returned],
  ["المقبوض من الزبائن (د.ع)", (flow) => flow.collected],
  [TODAY_PROGRESS_LABEL, (flow) => formatShare(todayProgress(flow))],
  [ATTEMPT_SUCCESS_LABEL, (flow) => formatShare(attemptSuccess(flow))],
];

const dayOf = ({ flow, previous }: Overview) =>
  sheet(
    "أرقام اليوم",
    [
      { label: "البيان", width: 28, value: ([label]) => label },
      { label: "اليوم", kind: "number", value: ([, value]) => value(flow) },
      { label: "اليوم الذي قبله", kind: "number", value: ([, value]) => value(previous) },
    ],
    FLOW,
  );

const nowOf = ({ now, twoSystems }: Overview) =>
  facts("أين الشحنات المفتوحة الآن", [
    ["بانتظار الاستلام", now.fresh],
    ["استُلمت من التاجر", now.pickedUp],
    ["في المخزن", now.atWarehouse],
    ["بين الفروع", now.inTransit],
    ["عند المندوبين", now.outForDelivery],
    ["متأخرة", now.late],
    ["بلا منطقة", now.needsArea],
    ["تنبيه", newSystemOnly(twoSystems)],
  ]);

const WEEK: Column<Overview["week"][number]>[] = [
  { label: "اليوم", value: (day) => formatDate(day.day) },
  { label: "سُلّمت", kind: "number", value: (day) => day.delivered, total: true },
  { label: "محاولات لم تنجح", kind: "number", value: (day) => day.failed, total: true },
  {
    label: ATTEMPT_SUCCESS_LABEL,
    kind: "number",
    value: (day) => formatShare(attemptSuccess(day)),
  },
];

const REGIONS: Column<Overview["regions"][number]>[] = [
  { label: "الإقليم", value: (region) => region.name },
  { label: "الفروع", kind: "number", value: (region) => region.branchCount, total: true },
  { label: "خرجت", kind: "number", value: (region) => region.outForDelivery, total: true },
  { label: "سُلّمت", kind: "number", value: (region) => region.delivered, total: true },
  {
    label: ATTEMPT_SUCCESS_LABEL,
    kind: "number",
    value: (region) => formatShare(attemptSuccess(region)),
  },
];

const COURIERS: Column<BranchCourier>[] = [
  { label: "المندوب", value: (courier) => courier.fullName },
  { label: "الموبايل", kind: "code", value: (courier) => courier.phone },
  { label: "بعهدته الآن", kind: "number", value: (courier) => courier.holding, total: true },
  { label: "سلّم اليوم", kind: "number", value: (courier) => courier.deliveredToday, total: true },
  {
    label: "قبض اليوم (د.ع)",
    kind: "number",
    width: 15,
    value: (courier) => courier.collectedToday,
    total: true,
  },
];

const branchesOf = (closingDay: string): Column<BranchBoard["items"][number]>[] => [
  { label: "الفرع", value: (branch) => branch.name },
  { label: "الرمز", kind: "code", width: 8, value: (branch) => branch.code },
  { label: "الإقليم", width: 14, value: (branch) => branch.regionName },
  { label: "المدير", value: (branch) => branch.managerName ?? "بلا مدير" },
  {
    label: "الموظفون",
    kind: "number",
    width: 8,
    value: (branch) => branch.staffCount,
    total: true,
  },
  { label: "متأخرة", kind: "number", width: 9, value: (branch) => branch.late, total: true },
  { label: "في المخزن", kind: "number", value: (branch) => branch.atWarehouse, total: true },
  { label: "عند المندوبين", kind: "number", value: (branch) => branch.outNow, total: true },
  {
    label: "خرجت في اليوم",
    kind: "number",
    value: (branch) => branch.outForDelivery,
    total: true,
    excelOnly: true,
  },
  { label: "سُلّمت", kind: "number", width: 9, value: (branch) => branch.delivered, total: true },
  {
    label: "محاولات لم تنجح",
    kind: "number",
    value: (branch) => branch.failed,
    total: true,
    excelOnly: true,
  },
  {
    label: ATTEMPT_SUCCESS_LABEL,
    kind: "number",
    value: (branch) => formatShare(attemptSuccess(branch)),
  },
  {
    label: "المقبوض (د.ع)",
    kind: "number",
    width: 14,
    value: (branch) => branch.collected,
    total: true,
  },
  {
    label: `يوم ${formatDate(closingDay)}`,
    width: 14,
    value: ({ isYesterdayClosed }) =>
      isYesterdayClosed === null ? null : isYesterdayClosed ? "انتهى" : "لم ينتهِ",
  },
  {
    label: "الحالة",
    width: 10,
    value: branchStateLabel,
    excelOnly: true,
  },
];

const placeAndDay = (query: {
  day?: string | undefined;
  regionId?: number | undefined;
  branchId?: number | undefined;
}): Filter[] => [
  ["اليوم", query.day && formatDate(query.day)],
  ["الإقليم", named("region", query.regionId)],
  ["الفرع", named("branch", query.branchId)],
];

export function dashboardExports(app: App, exporter: Exporter, dashboard: DashboardService): void {
  exporter.route(app, {
    name: "overview",
    permissions: ["dashboard.use"],
    query: overviewQuery,
    filters: placeAndDay,
    read: async (actor, query) => {
      const overview = await dashboard.overview(actor, query);
      const sheets: Sheet[] = [
        dayOf(overview),
        nowOf(overview),
        sheet("الأسبوع", WEEK, overview.week),
      ];
      const branchId = query.branchId ?? actor.branchId;
      if (branchId === null) sheets.push(sheet("الأقاليم", REGIONS, overview.regions));
      else if (can(actor, "branches.read")) {
        sheets.push(sheet("المندوبون", COURIERS, await dashboard.couriers(actor, branchId)));
      }
      return { title: "ملخص اليوم", sheets };
    },
  });
  exporter.route(app, {
    name: "branches",
    permissions: ["branches.read"],
    query: branchBoardQuery.omit({ page: true, size: true }),
    filters: (query) => [
      ...placeAndDay(query),
      ["بحث", searched(query.q)],
      ["المعروض", SHOWN[query.show]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, total, closingDay } = await dashboard.branchBoard(actor, {
        ...query,
        page: 1,
        size: maxRows,
      });
      return {
        title: "الفروع",
        sheets: [sheet("الفروع", branchesOf(closingDay), items)],
        complete: items.length === total,
      };
    },
  });
}
