/** مسارات الفروع، وتقرير ما كلّفته رحلاتها */
import {
  branchRouteBody,
  branchRouteCreateBody,
  branchRouteListQuery,
  branchRouteListSchema,
  idParam,
  REPORTS,
  transportReportQuery,
  transportReportSchema,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { branchRouteExports } from "./branch-routes.exports.ts";
import { createRoutes, listRoutes, updateRoute } from "./branch-routes.service.ts";
import { transportReport } from "./transport-report.ts";

export const branchRoutesModule: Module = {
  name: "branch-routes",
  register(app, { db, exporter }) {
    branchRouteExports(app, exporter, db);

    app.get(
      "/api/branch-routes",
      {
        // من يفتح الرحلة يحتاج أن يعرف من يحملها ومتى تصل
        onRequest: allow("branches.read", "shipments.store"),
        schema: { querystring: branchRouteListQuery, response: { 200: branchRouteListSchema } },
      },
      async (request) => listRoutes(db, actorOf(request), request.query),
    );
    app.post(
      "/api/branch-routes",
      {
        onRequest: allow("branches.write"),
        schema: { body: branchRouteCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await createRoutes(db, actorOf(request), request.body, metaOf(request))),
    );
    app.put(
      "/api/branch-routes/:id",
      {
        onRequest: allow("branches.write"),
        schema: { params: idParam, body: branchRouteBody, response: { 200: ok } },
      },
      async (request) => {
        await updateRoute(db, actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/reports/transport",
      {
        onRequest: allow(...REPORTS.transport.permissions),
        schema: { querystring: transportReportQuery, response: { 200: transportReportSchema } },
      },
      async (request) => transportReport(db, actorOf(request), request.query),
    );
  },
};
