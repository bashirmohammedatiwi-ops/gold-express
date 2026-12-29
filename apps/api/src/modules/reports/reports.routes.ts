/** التقارير. كل واحد قراءة وملف، ومن يفتحه مكتوب في REPORTS */
import {
  outcomesReportQuery,
  outcomesReportSchema,
  REPORTS,
  type ReportName,
  reportQuery,
  stagesReportSchema,
} from "@dahab/shared";
import type { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { outcomesReport } from "./outcomes.ts";
import { reportExports } from "./reports.exports.ts";
import { stagesReport } from "./stages.ts";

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
  },
};
