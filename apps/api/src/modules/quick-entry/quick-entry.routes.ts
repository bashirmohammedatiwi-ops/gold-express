/** وصل بعد وصل بلوحة المفاتيح وحدها */
import {
  can,
  canQuickEnter,
  entriesTodaySchema,
  numberParam,
  quickEntryBody,
  receiptLookupQuery,
  receiptLookupSchema,
  shipmentSchema,
  undoEntryBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { ShipmentWriter } from "../shipments/shipment-writer.service.ts";
import { QuickEntry } from "./quick-entry.service.ts";

const expectedWriter = { expectedUserId: z.uuid().optional() };
function verifyWriter(id: string, expected?: string) {
  if (expected && expected !== id)
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. عُد إلى حساب الإدخال الأصلي.");
}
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
      {
        onRequest,
        schema: {
          body: quickEntryBody.safeExtend(expectedWriter),
          response: { 201: shipmentSchema },
        },
      },
      async (request, reply) => {
        const actor = actorOf(request);
        if (!canQuickEnter(actor)) throw forbidden();
        // هوية الكاتب من جلسة الخادم. القيمة المرسلة تمنع حفظ وصل مفتوح بحساب تبدّل في نافذة أخرى.
        const { expectedUserId, ...body } = request.body;
        verifyWriter(actor.id, expectedUserId);
        // المخزن تفحصه عمليته. والتوزيع لمن يشرف على المندوبين وحده
        if (request.body.courierId !== null && !can(actor, "couriers.supervise")) throw forbidden();
        return reply.status(201).send(await entry.save(actor, body, metaOf(request)));
      },
    );
    app.get(
      "/api/shipments/entries/receipt",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: receiptLookupQuery, response: { 200: receiptLookupSchema } },
      },
      async (request) => entry.receipt(actorOf(request), request.query),
    );
    app.get(
      "/api/shipments/entries",
      {
        onRequest,
        schema: { querystring: z.object(expectedWriter), response: { 200: entriesTodaySchema } },
      },
      async (request) => {
        const actor = actorOf(request);
        if (!can(actor, "shipments.read")) throw forbidden();
        verifyWriter(actor.id, request.query.expectedUserId);
        return entry.today(actor);
      },
    );
    app.post(
      "/api/shipments/:number/undo-entry",
      {
        onRequest,
        schema: {
          params: numberParam,
          body: undoEntryBody.extend(expectedWriter),
          response: { 200: ok },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        if (!can(actor, "shipments.read")) throw forbidden();
        verifyWriter(actor.id, request.body.expectedUserId);
        await entry.undo(actor, request.params.number, request.body.requestId);
        return done;
      },
    );
  },
};
