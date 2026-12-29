/** عمل واحد على كل ما حدده الموظف، ومعاينته قبله */
import { BULK_ACTIONS, bulkBody, bulkPreviewBody, bulkResultSchema } from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { BulkService } from "./bulk.service.ts";

export const bulkModule: Module = {
  name: "bulk",
  register(app, { db, events }) {
    const bulk = new BulkService(db, new OperationsService(db, events));
    const onRequest = allow(...Object.values(BULK_ACTIONS).map(({ permission }) => permission));
    const response = { 200: bulkResultSchema };

    for (const [url, body, isPreview] of [
      ["/api/shipments/bulk/preview", bulkPreviewBody, true],
      ["/api/shipments/bulk", bulkBody, false],
    ] as const) {
      app.post(url, { onRequest, schema: { body, response } }, async (request) =>
        bulk.run(actorOf(request), request.body, {
          meta: metaOf(request),
          log: request.log,
          isPreview,
        }),
      );
    }
  },
};
