/** أرقام الرئيسية والفروع */
import {
  branchBoardQuery,
  branchBoardSchema,
  branchCourierSchema,
  idParam,
  overviewQuery,
  overviewSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { countShipment } from "./branch-days.ts";
import { dashboardExports } from "./dashboard.exports.ts";
import { DashboardService } from "./dashboard.service.ts";

export const dashboardModule: Module = {
  name: "dashboard",
  register(app, { db, events, exporter }) {
    const dashboard = new DashboardService(db);
    events.onShipment(countShipment);
    dashboardExports(app, exporter, dashboard);

    app.get(
      "/api/overview",
      {
        onRequest: allow("dashboard.use"),
        schema: { querystring: overviewQuery, response: { 200: overviewSchema } },
      },
      async (request) => dashboard.overview(actorOf(request), request.query),
    );
    app.get(
      "/api/overview/branches",
      {
        onRequest: allow("branches.read"),
        schema: { querystring: branchBoardQuery, response: { 200: branchBoardSchema } },
      },
      async (request) => dashboard.branchBoard(actorOf(request), request.query),
    );
    app.get(
      "/api/branches/:id/couriers",
      {
        onRequest: allow("branches.read"),
        schema: { params: idParam, response: { 200: z.array(branchCourierSchema) } },
      },
      async (request) => dashboard.couriers(actorOf(request), request.params.id),
    );
  },
};
