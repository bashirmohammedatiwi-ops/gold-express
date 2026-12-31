/** ملفات التقارير عمن يعمل معنا: التجار والمندوبون والموظفون */
import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  CALLS_BY,
  type CallsBy,
  type CallsRow,
  COURIERS_BY,
  type CouriersReportQuery,
  type CouriersRow,
  callsReportQuery,
  couriersReportQuery,
  dayOfText,
  formatDate,
  formatShare,
  hourSaid,
  type MerchantsRow,
  merchantsReportQuery,
  type PickupsRow,
  pickupsReportQuery,
  REPORTS,
  SILENCES,
  type StaffRow,
  staffReportQuery,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { callsReport } from "./calls.ts";
import { couriersReport } from "./couriers.ts";
import { merchantsReport } from "./merchants.ts";
import { pickupsReport } from "./pickups.ts";
import { placeFilters } from "./report-places.ts";
import { dayColumns, EVERY_ROW, periodFilters, reportFile } from "./reports.exports.ts";

import { staffReport } from "./staff.ts";

const MERCHANTS: Column<MerchantsRow>[] = [
  { label: "التاجر", width: 24, value: (r) => r.name },
  { label: "الفرع", width: 20, value: (r) => r.branchName },
  { label: "آخر شحنة", width: 16, value: (r) => r.lastDay },
  { label: "منذ كم يوم", kind: "number", value: (r) => r.days },
  { label: "كان يرسل في الشهر", kind: "number", value: (r) => r.before, total: true },
];

const courierColumns = (
  { by, from }: CouriersReportQuery,
  sees: { cash: boolean; days: number },
): Column<CouriersRow>[] => [
  { label: COURIERS_BY[by], width: 24, value: (r) => r.name },
  ...(by === "courier" ? [{ label: "فرعه", width: 20, value: (r: CouriersRow) => r.note }] : []),
  { label: by === "day" ? "مندوبون عملوا" : "أيام عمله", kind: "number", value: (r) => r.worked },
  { label: "سُلّمت", kind: "number", value: (r) => r.delivered, total: true },
  { label: "لم تنجح", kind: "number", value: (r) => r.failed, total: true },
  { label: ATTEMPT_SUCCESS_LABEL, value: (r) => formatShare(attemptSuccess(r)) },
  { label: "ساعات التسليم", kind: "number", value: (r) => rounded(r.hours?.value ?? null) },
  {
    ...{ label: "حُسبت من", kind: "number", excelOnly: true },
    value: (r) => r.hours?.sample ?? null,
  },
  ...(sees.cash ? [DIFFERENCES] : []),
  ...dayColumns<CouriersRow>(from, sees.days),
];
const DIFFERENCES: Column<CouriersRow> = {
  ...{ label: "فروق النقد", kind: "number", total: true },
  value: (r) => r.differences,
};
const rounded = (hours: number | null) => (hours === null ? null : Math.round(hours * 10) / 10);

const PICKUPS: Column<PickupsRow>[] = [
  { label: "المندوب", width: 24, value: (r) => r.name },
  { label: "فرعه", width: 20, value: (r) => r.note },
  { label: "الطلبات", kind: "number", value: (r) => r.asked, total: true },
  { label: "استُلمت", kind: "number", value: (r) => r.done, total: true },
  { label: "في موعدها", kind: "number", value: (r) => r.onTime, total: true },
  { label: "عاد بلا استلام", kind: "number", value: (r) => r.missed, total: true },
];

const STAFF: Column<StaffRow>[] = [
  { label: "الموظف", width: 24, value: (r) => r.name },
  { label: "فرعه", width: 20, value: (r) => r.note },
  { label: "شحنات أدخلها", kind: "number", value: (r) => r.entered, total: true },
  { label: "اتصالاته", kind: "number", value: (r) => r.calls, total: true },
  { label: "شحنات اتصل بشأنها", kind: "number", value: (r) => r.called },
  { label: "تذاكر أنهاها", kind: "number", value: (r) => r.closed, total: true },
  { label: "دقائق حتى أول رد", kind: "number", value: (r) => rounded(r.firstAnswer.value) },
  { label: "حُسبت من", kind: "number", value: (r) => r.firstAnswer.sample, excelOnly: true },
];

const callName = (by: CallsBy, { name }: CallsRow): string => {
  if (by === "day") return formatDate(dayOfText(name));
  return by === "hour" ? hourSaid(Number(name)) : name;
};
const callColumns = (by: CallsBy): Column<CallsRow>[] => [
  { label: CALLS_BY[by], width: 24, value: (r) => callName(by, r) },
  { label: "الاتصالات", kind: "number", value: (r) => r.calls, total: true },
  { label: "رد منهم", kind: "number", value: (r) => r.reached, total: true },
  { label: "انتهت بموعد", kind: "number", value: (r) => r.dates, total: true },
  { label: "انتهت براجع", kind: "number", value: (r) => r.returns, total: true },
  { label: "الشحنات", kind: "number", value: (r) => r.shipments },
];

export function peopleExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    ...reportFile("staff"),
    query: staffReportQuery,
    filters: periodFilters,
    read: async (actor, query) => ({
      title: REPORTS.staff.label,
      sheets: [
        sheet(
          "الموظفون",
          STAFF,
          (await staffReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
  exporter.route(app, {
    ...reportFile("calls"),
    query: callsReportQuery,
    filters: (query) => [...periodFilters(query), ["حسب", CALLS_BY[query.by]]],
    read: async (actor, query) => {
      const { items, tickets } = await callsReport(db, actor, { ...query, page: 1 }, EVERY_ROW);
      return {
        title: REPORTS.calls.label,
        sheets: [
          sheet(CALLS_BY[query.by], callColumns(query.by), items),
          facts("تذاكر الدعم", [
            ["فُتحت في هذه الأيام", tickets.opened],
            ["رُدّ عليها", tickets.answered],
            ["دقائق حتى أول رد (الوسيط)", rounded(tickets.firstAnswer.value)],
          ]),
        ],
      };
    },
  });
  exporter.route(app, {
    ...reportFile("couriers"),
    query: couriersReportQuery,
    filters: (query) => [
      ...periodFilters(query),
      ["المندوب", named("user", query.courierId)],
      ["حسب", COURIERS_BY[query.by]],
    ],
    read: async (actor, query) => {
      const { items, total } = await couriersReport(db, actor, { ...query, page: 1 }, EVERY_ROW);
      const sees = { cash: total.differences !== null, days: items[0]?.days.length ?? 0 };
      return {
        title: REPORTS.couriers.label,
        sheets: [sheet(COURIERS_BY[query.by], courierColumns(query, sees), items)],
      };
    },
  });
  exporter.route(app, {
    ...reportFile("pickups"),
    query: pickupsReportQuery,
    filters: periodFilters,
    read: async (actor, query) => ({
      title: REPORTS.pickups.label,
      sheets: [
        sheet(
          "المندوبون",
          PICKUPS,
          (await pickupsReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
  exporter.route(app, {
    ...reportFile("merchants"),
    query: merchantsReportQuery,
    filters: (query) => [...placeFilters(query), ["الحالة", SILENCES[query.silence]]],
    read: async (actor, query) => ({
      title: REPORTS.merchants.label,
      sheets: [
        sheet(
          SILENCES[query.silence],
          MERCHANTS,
          (await merchantsReport(db, actor, { ...query, page: 1 }, EVERY_ROW)).items,
        ),
      ],
    }),
  });
}
