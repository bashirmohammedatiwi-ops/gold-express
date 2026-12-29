/** التقارير. كل واحد قراءة وملف، ومن يفتحه مكتوب في REPORTS */
import {
  callsReportQuery,
  callsReportSchema,
  couriersReportQuery,
  couriersReportSchema,
  dailyReportSchema,
  enteredReportQuery,
  enteredReportSchema,
  mapReportSchema,
  merchantsReportQuery,
  merchantsReportSchema,
  outcomesReportQuery,
  outcomesReportSchema,
  pickupsReportQuery,
  pickupsReportSchema,
  REPORTS,
  type ReportName,
  repeatedReportQuery,
  repeatedReportSchema,
  reportPlaceQuery,
  reportQuery,
  staffReportQuery,
  staffReportSchema,
  stagesReportSchema,
  stuckReportQuery,
  stuckReportSchema,
} from "@dahab/shared";
import type { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { callsReport } from "./calls.ts";
import { couriersReport } from "./couriers.ts";
import { dailyReport } from "./daily.ts";
import { enteredReport } from "./entered.ts";
import { sumReports } from "./entry-sums.ts";
import { merchantsReport } from "./merchants.ts";
import { outcomesReport } from "./outcomes.ts";
import { peopleExports } from "./people.exports.ts";
import { pickupsReport } from "./pickups.ts";
import { repeatedReport } from "./repeated.ts";
import { reportExports } from "./reports.exports.ts";
import { staffReport } from "./staff.ts";
import { stagesReport } from "./stages.ts";
import { stuckReport } from "./stuck.ts";
import { mapReport } from "./work-map.ts";

const HOUR = 3_600_000;

const report = <Query extends z.ZodType, Answer extends z.ZodType>(
  name: ReportName,
  querystring: Query,
  answer: Answer,
) => ({
  onRequest: allow(...REPORTS[name].permissions),
  schema: { querystring, response: { 200: answer } },
});

export const reportsModule: Module = {
  name: "reports",
  register(app, { db, exporter, background }) {
    background.add({ name: "report_sums", everyMs: HOUR, run: () => sumReports(db) });
    reportExports(app, exporter, db);
    peopleExports(app, exporter, db);

    app.get("/api/reports/map", report("map", reportPlaceQuery, mapReportSchema), async (request) =>
      mapReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/daily",
      report("daily", reportQuery, dailyReportSchema),
      async (request) => dailyReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/stages",
      report("stages", reportQuery, stagesReportSchema),
      async (request) => stagesReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/outcomes",
      report("outcomes", outcomesReportQuery, outcomesReportSchema),
      async (request) => outcomesReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/stuck",
      report("stuck", stuckReportQuery, stuckReportSchema),
      async (request) => stuckReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/entered",
      report("entered", enteredReportQuery, enteredReportSchema),
      async (request) => enteredReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/repeated",
      report("repeated", repeatedReportQuery, repeatedReportSchema),
      async (request) => repeatedReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/merchants",
      report("merchants", merchantsReportQuery, merchantsReportSchema),
      async (request) => merchantsReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/couriers",
      report("couriers", couriersReportQuery, couriersReportSchema),
      async (request) => couriersReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/pickups",
      report("pickups", pickupsReportQuery, pickupsReportSchema),
      async (request) => pickupsReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/staff",
      report("staff", staffReportQuery, staffReportSchema),
      async (request) => staffReport(db, actorOf(request), request.query),
    );
    app.get(
      "/api/reports/calls",
      report("calls", callsReportQuery, callsReportSchema),
      async (request) => callsReport(db, actorOf(request), request.query),
    );
  },
};
