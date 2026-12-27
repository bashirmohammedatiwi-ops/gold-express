/** بطاقة الزبون عند كتابة الهاتف. تبدأ مطفأة، وتُشغّل بعد رأي المحامي */
import {
  customerAddressSchema,
  customerLookupBody,
  customerLookupSchema,
  ownCustomerLookupBody,
  uuidParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { createsShipments, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { memberAsker, ourAsker } from "./asker.ts";
import { CustomerCardService } from "./customer-card.service.ts";

export const customersModule: Module = {
  name: "customers",
  optional: {
    label: "بطاقة الزبون عند كتابة الهاتف",
    about: "يكتب التاجر أو الموظف هاتف الزبون، فتظهر نتائج طلباته السابقة وعنوانه إن سُمح به.",
    before: "رأي المحامي في خصوصية الزبائن، ونص يقرؤه الزبون عن بياناته.",
  },
  register(app, { db, config, events }) {
    const card = new CustomerCardService(db, config.SECRETS_KEYS[0]);
    events.onShipment((tx, happening) => card.linkShipment(tx, happening));

    app.post(
      "/api/customer-lookups",
      {
        onRequest: allow("shipments.write"),
        schema: { body: customerLookupBody, response: { 200: customerLookupSchema } },
      },
      async (request) => card.look(ourAsker(actorOf(request)), request.body, metaOf(request)),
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
        card.accept(ourAsker(actorOf(request)), request.params.id, request.body, metaOf(request)),
    );

    app.post(
      "/api/merchant-app/customer-lookups",
      {
        onRequest: createsShipments,
        schema: { body: ownCustomerLookupBody, response: { 200: customerLookupSchema } },
      },
      async (request) => {
        const member = memberOf(request);
        const input = { ...request.body, merchantId: member.merchantId };
        return card.look(memberAsker(member), input, metaOf(request));
      },
    );
    app.post(
      "/api/merchant-app/customer-lookups/:id/acceptance",
      {
        onRequest: createsShipments,
        schema: {
          params: uuidParam,
          body: ownCustomerLookupBody,
          response: { 200: z.array(customerAddressSchema) },
        },
      },
      async (request) => {
        const member = memberOf(request);
        const input = { ...request.body, merchantId: member.merchantId };
        return card.accept(memberAsker(member), request.params.id, input, metaOf(request));
      },
    );
  },
};
