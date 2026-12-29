/** أماكن الاستلام ومندوبوها، وضم حساب مكرر */
import {
  idParam,
  merchantPlacesQuery,
  merchantPlacesSchema,
  mergeBody,
  mergePreviewSchema,
  mergeQuery,
  usualCourierBody,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { type App, done, ok } from "../../http/module.ts";
import { MergeService } from "./merge.service.ts";
import type { PlacesService } from "./places.service.ts";

export function placeRoutes(app: App, db: Db, places: PlacesService): void {
  const merges = new MergeService(db);
  app.get(
    "/api/merchant-places",
    {
      onRequest: allow("merchants.read"),
      schema: { querystring: merchantPlacesQuery, response: { 200: merchantPlacesSchema } },
    },
    async (request) => places.list(actorOf(request), request.query),
  );
  app.put(
    "/api/merchants/:id/pickup-courier",
    {
      onRequest: allow("merchants.write", "couriers.supervise"),
      schema: { params: idParam, body: usualCourierBody, response: { 200: ok } },
    },
    async (request) => {
      await places.setCourier(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
  app.get(
    "/api/merchants/:id/merge",
    {
      onRequest: allow("merchants.write"),
      schema: { params: idParam, querystring: mergeQuery, response: { 200: mergePreviewSchema } },
    },
    async (request) => merges.preview(actorOf(request), request.params.id, request.query.fromId),
  );
  app.post(
    "/api/merchants/:id/merge",
    {
      onRequest: allow("merchants.write"),
      schema: { params: idParam, body: mergeBody, response: { 200: ok } },
    },
    async (request) => {
      await merges.merge(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
}
