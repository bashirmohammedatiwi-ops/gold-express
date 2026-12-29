/** التقارير. كل واحد قراءة وملف، ومن يفتحه مكتوب في REPORTS */
import {
  enteredReportQuery,
  enteredReportSchema,
  merchantsReportQuery,
  merchantsReportSchema,
  outcomesReportQuery,
  outcomesReportSchema,
  REPORTS,
  type ReportName,
  repeatedReportQuery,
  repeatedReportSchema,
  reportQuery,
  stagesReportSchema,
  stuckReportQuery,
  stuckReportSchema,
} from "@dahab/shared";
import type { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { enteredReport } from "./entered.ts";
import { merchantsReport } from "./merchants.ts";
import { outcomesReport } from "./outcomes.ts";
import { peopleExports } from "./people.exports.ts";
import { repeatedReport } from "./repeated.ts";
import { reportExports } from "./reports.exports.ts";
import { stagesReport } from "./stages.ts";
import { stuckReport } from "./stuck.ts";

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
  register(app, { db, exporter }) {
    reportExports(app, exporter, db);
    peopleExports(app, exporter, db);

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
  },
};
