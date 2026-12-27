/** بطاقة الزبون عند كتابة الهاتف. تبدأ مطفأة، وتُشغّل بعد رأي المحامي */
import {
  customerAddressSchema,
  customerLookupBody,
  customerLookupSchema,
  ownCustomerLookupBody,
  ownCustomersQuery,
  recentCustomerSchema,
  uuidParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { createsShipments, memberOf } from "../../http/member-guard.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { memberAsker, ourAsker } from "./asker.ts";
import { CustomerCardService } from "./customer-card.service.ts";
import { OwnCustomersService } from "./own-customers.service.ts";
import { PhoneMarks } from "./phone-marks.ts";

export const customersModule: Module = {
  name: "customers",
  optional: {
    label: "بطاقة الزبون عند كتابة الهاتف",
    about: "يكتب التاجر أو الموظف هاتف الزبون، فتظهر نتائج طلباته السابقة وعنوانه إن سُمح به.",
    before: "رأي المحامي في خصوصية الزبائن، ونص يقرؤه الزبون عن بياناته.",
  },
  register(app, { db, config, events }) {
    const marks = new PhoneMarks(config.SECRETS_KEYS);
    const card = new CustomerCardService(db, marks);
    const own = new OwnCustomersService(db, marks);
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
    app.get(
      "/api/merchant-app/customers",
      {
        onRequest: createsShipments,
        schema: {
          querystring: ownCustomersQuery,
          response: { 200: z.array(recentCustomerSchema) },
        },
      },
      async (request) => own.recent(memberOf(request), request.query.number),
    );
    app.post(
      "/api/merchant-app/customer-removals",
      {
        onRequest: createsShipments,
        schema: { body: ownCustomerLookupBody, response: { 200: ok } },
      },
      async (request) => {
        await own.remove(memberOf(request), request.body.phone, metaOf(request));
        return done;
      },
    );
  },
};
