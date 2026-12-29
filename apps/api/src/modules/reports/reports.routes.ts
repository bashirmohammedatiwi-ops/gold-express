/** التقارير. كل واحد قراءة وملف، ومن يفتحه مكتوب في REPORTS */
import { REPORTS, reportQuery, stagesReportSchema } from "@dahab/shared";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { reportExports } from "./reports.exports.ts";
import { stagesReport } from "./stages.ts";

export const reportsModule: Module = {
  name: "reports",
  register(app, { db, exporter }) {
    reportExports(app, exporter, db);

    app.get(
      "/api/reports/stages",
      {
        onRequest: allow(...REPORTS.stages.permissions),
        schema: { querystring: reportQuery, response: { 200: stagesReportSchema } },
      },
      async (request) => stagesReport(db, actorOf(request), request.query),
    );
  },
};
