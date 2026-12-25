/** بطاقة الزبون عند كتابة الهاتف. تبدأ مطفأة، وتُشغّل بعد رأي المحامي */
import {
  customerAddressSchema,
  customerLookupBody,
  customerLookupSchema,
  uuidParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { CustomerCardService } from "./customer-card.service.ts";

export const customersModule: Module = {
  name: "customers",
  optionalLabel: "بطاقة الزبون عند كتابة الهاتف",
  register(app, { db, config, events }) {
    const card = new CustomerCardService(db, config.SECRETS_KEYS[0]);
    events.onShipment((tx, happening) => card.linkShipment(tx, happening));

    app.post(
      "/api/customer-lookups",
      {
        onRequest: allow("shipments.write"),
        schema: { body: customerLookupBody, response: { 200: customerLookupSchema } },
      },
      async (request) => card.look(actorOf(request), request.body, metaOf(request)),
    );
    app.post(
      "/api/customer-lookups/:id/acceptance",
      {
        onRequest: allow("shipments.write"),
        schema: {
          params: uuidParam,
          body: customerLookupBody,
          response: { 200: z.array(customerAddressSchema) },
        },
      },
      async (request) =>
        card.accept(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
  },
};
