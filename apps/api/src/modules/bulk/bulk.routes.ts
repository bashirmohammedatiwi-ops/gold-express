/** عمل واحد على كل ما حدده الموظف، ومعاينته قبله */
import { BULK_ACTIONS, bulkBody, bulkPreviewBody, bulkResultSchema } from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { selectionOwner, verifySelectionOwner } from "../dispatch/selection-owner.ts";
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
      const schema = { body: body.safeExtend(selectionOwner), response };
      app.post(url, { onRequest, schema }, async (request) => {
        const actor = actorOf(request);
        verifySelectionOwner(actor.id, request.body.expectedUserId);
        return bulk.run(actor, request.body, {
          meta: metaOf(request),
          log: request.log,
          isPreview,
        });
      });
    }
  },
};
