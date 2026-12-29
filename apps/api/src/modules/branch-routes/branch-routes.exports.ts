/** ملفات المسارات، وما كلّفته رحلاتها */
import {
  type BranchRoute,
  branchRouteListQuery,
  CARRIED_BY,
  daysSaid,
  REPORTS,
  TRANSPORT_LEVELS,
  type TransportRow,
  transportReportQuery,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { EVERY_ROW, periodFilters, reportFile } from "../reports/reports.exports.ts";
import { listRoutes } from "./branch-routes.service.ts";
import { transportReport } from "./transport-report.ts";

const ROUTES: Column<BranchRoute>[] = [
  { label: "من", width: 14, value: (r) => r.fromBranchName },
  { label: "إلى", width: 14, value: (r) => r.toBranchName },
  { label: "من يحملها", value: (r) => r.haulerName ?? CARRIED_BY[r.carriedBy] },
  { label: "مندوب الربط", value: (r) => r.driverName },
  { label: "شحنة المركز (د.ع)", kind: "number", value: (r) => r.costCenter },
  { label: "شحنة الأطراف (د.ع)", kind: "number", value: (r) => r.costOutskirts },
  { label: "ثابت الرحلة (د.ع)", kind: "number", value: (r) => r.costTrip },
  { label: "تخرج", width: 20, value: (r) => daysSaid(r.days) },
  { label: "الساعة", width: 9, value: (r) => r.leavesAt },
  { label: "ساعات الطريق", kind: "number", value: (r) => r.hours },
  { label: "الحالة", width: 10, value: (r) => (r.isActive ? "يعمل" : "متوقف") },
];

const TRANSPORT = (by: keyof typeof TRANSPORT_LEVELS): Column<TransportRow>[] => [
  { label: by === "route" ? "من" : "الفرع", value: (r) => r.fromBranchName },
  ...(by === "route" ? [{ label: "إلى", value: (r: TransportRow) => r.toBranchName }] : []),
  { label: "الرحلات", kind: "number", value: (r) => r.trips, total: true },
  { label: "الشحنات", kind: "number", value: (r) => r.shipments, total: true },
  { label: "منها إلى الأطراف", kind: "number", value: (r) => r.outskirts, total: true },
  { label: "كلفتها (د.ع)", kind: "number", value: (r) => r.cost, total: true },
  { label: "غُيّرت كلفتها", kind: "number", value: (r) => r.changed, total: true },
  { label: "بلا كلفة", kind: "number", value: (r) => r.uncosted, total: true },
  ...(by === "branch"
    ? [
        {
          label: "دفعه على النقل (د.ع)",
          kind: "number" as const,
          value: (r: TransportRow) => r.paid,
          total: true,
        },
      ]
    : []),
];

export function branchRouteExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "branch-routes",
    permissions: ["branches.read"],
    query: branchRouteListQuery.omit({ page: true }),
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ["من", named("branch", query.fromBranchId)],
      ["إلى", named("branch", query.toBranchId)],
      ["من يحملها", query.carriedBy && CARRIED_BY[query.carriedBy]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, total } = await listRoutes(db, actor, { ...query, page: 1 }, maxRows);
      return {
        title: "مسارات الفروع",
        sheets: [sheet("المسارات", ROUTES, items)],
        complete: items.length === total,
      };
    },
  });
  exporter.route(app, {
    ...reportFile("transport"),
    query: transportReportQuery,
    filters: (query) => [...periodFilters(query), ["الصفوف", TRANSPORT_LEVELS[query.by]]],
    read: async (actor, query) => {
      const everyRow = { ...query, page: 1 };
      const { items } = await transportReport(db, actor, everyRow, EVERY_ROW);
      return {
        title: REPORTS.transport.label,
        sheets: [sheet(TRANSPORT_LEVELS[query.by], TRANSPORT(query.by), items)],
      };
    },
  });
}
