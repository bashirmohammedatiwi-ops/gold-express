/** مسارات شركة التوصيل في واجهة الربط. مفتاحها مفتاح حسابها، وتنشئه بنفسها */
import {
  apiCarrierParcelsQuery,
  apiCarrierParcelsSchema,
  apiCarrierResultsSchema,
  apiCarrierUpdatesBody,
} from "@dahab/shared";
import type { Db } from "../../../db/client.ts";
import type { App } from "../../../http/module.ts";
import { createApiGuard, forLiveKeys, keyOf } from "../../public-api/api-guard.ts";
import { linkScope } from "../../public-api/link-scope.ts";
import type { TheirLink } from "./their-link.ts";

export function theirLinkRoutes(app: App, db: Db, link: TheirLink): void {
  const liveOnly = forLiveKeys(createApiGuard(db));
  app.register(
    async (v1: App) => {
      linkScope(v1, db);
      v1.get(
        "/parcels",
        {
          onRequest: liveOnly("shipments.read"),
          schema: {
            querystring: apiCarrierParcelsQuery,
            response: { 200: apiCarrierParcelsSchema },
          },
        },
        async (request) => link.parcels(keyOf(request).member, request.query),
      );
      v1.post(
        "/updates",
        {
          onRequest: liveOnly("shipments.create"),
          schema: { body: apiCarrierUpdatesBody, response: { 200: apiCarrierResultsSchema } },
        },
        async (request) => link.hear(keyOf(request).member, request.body.updates),
      );
    },
    { prefix: "/v1/carrier" },
  );
}
