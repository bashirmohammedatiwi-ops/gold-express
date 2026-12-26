/** ما حدث منذ آخر قراءة: طريق ثانٍ لما تحمله الإشعارات */
import { apiEventsQuery, apiEventsSchema } from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import type { App } from "../../http/module.ts";
import { readEvents } from "../webhooks/event-reader.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";

export function eventRoutes(v1: App, guard: ApiGuard, db: Db): void {
  v1.get(
    "/events",
    {
      onRequest: guard("shipments.read", "money.use"),
      schema: { querystring: apiEventsQuery, response: { 200: apiEventsSchema } },
    },
    async (request) => {
      const { member, mode } = keyOf(request);
      return readEvents(db, member, mode, request.query);
    },
  );
}
