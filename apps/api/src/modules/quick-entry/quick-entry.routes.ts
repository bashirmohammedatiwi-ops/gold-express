/** وصل بعد وصل بلوحة المفاتيح وحدها */
import {
  can,
  entriesTodaySchema,
  numberParam,
  quickEntryBody,
  shipmentSchema,
  undoEntryBody,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { forbidden } from "../../lib/errors.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { ShipmentWriter } from "../shipments/shipment-writer.service.ts";
import { QuickEntry } from "./quick-entry.service.ts";

export const quickEntryModule: Module = {
  name: "quick-entry",
  register(app, { db, events }) {
    const entry = new QuickEntry(
      db,
      new ShipmentWriter(db, events),
      new OperationsService(db, events),
    );
    const onRequest = allow("shipments.write");
    app.post(
      "/api/shipments/entries",
      { onRequest, schema: { body: quickEntryBody, response: { 201: shipmentSchema } } },
      async (request, reply) => {
        const actor = actorOf(request);
        // المخزن تفحصه عمليته. والتوزيع لمن يشرف على المندوبين وحده
        if (request.body.courierId !== null && !can(actor, "couriers.supervise")) throw forbidden();
        return reply.status(201).send(await entry.save(actor, request.body, metaOf(request)));
      },
    );
    app.get(
      "/api/shipments/entries",
      { onRequest, schema: { response: { 200: entriesTodaySchema } } },
      async (request) => entry.today(actorOf(request)),
    );
    app.post(
      "/api/shipments/:number/undo-entry",
      { onRequest, schema: { params: numberParam, body: undoEntryBody, response: { 200: ok } } },
      async (request) => {
        await entry.undo(actorOf(request), request.params.number, request.body.requestId);
        return done;
      },
    );
  },
};
