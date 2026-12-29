/** طلب في عدة طرود: يُنشأ مرة واحدة، ثم كل طرد شحنة تُقرأ وتُلغى ويُطبع ملصقها برقمها */
import { apiNumber, apiOrderBody, apiOrderSchema, apiParcelFields } from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { KeyAuth } from "../merchant-keys/key-auth.ts";
import { countCreated } from "../merchant-keys/unusual-use.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import type { ApiShipments } from "./api-shipments.ts";
import { noteOf } from "./request-log.ts";
import { readSent, unkeptIn } from "./sent-body.ts";

interface Needs {
  db: Db;
  shipmentsOf: (auth: KeyAuth) => ApiShipments;
}
const KNOWN = [apiOrderBody.shape, apiParcelFields];

export function orderRoutes(v1: App, guard: ApiGuard, { db, shipmentsOf }: Needs): void {
  v1.post(
    "/orders",
    {
      onRequest: guard("shipments.create"),
      // يُفحص في مكانه، فنعرف ما أرسله ولم نحفظه
      validatorCompiler: () => (value: unknown) => ({ value }),
      schema: { body: apiOrderBody, response: { 200: apiOrderSchema, 201: apiOrderSchema } },
    },
    async (request, reply) => {
      const auth = keyOf(request);
      const sent: unknown = request.body;
      const input = readSent(apiOrderBody, sent);
      const { reference, phone } = input;
      request.apiNote = noteOf({ reference, phone });
      const { isNew, order } = await shipmentsOf(auth).createOrder(
        auth.member,
        input,
        metaOf(request),
      );
      request.apiNote = noteOf({ reference, number: order.number, phone });
      if (isNew) await countCreated(db, auth.member, order.parcels.length);
      const warnings = [...order.warnings, ...unkeptIn(sent, input, KNOWN)];
      return reply.status(isNew ? 201 : 200).send({ ...order, warnings });
    },
  );
  v1.get(
    "/orders/:number",
    {
      onRequest: guard("shipments.read"),
      schema: { params: z.object({ number: apiNumber }), response: { 200: apiOrderSchema } },
    },
    async (request) => {
      const auth = keyOf(request);
      return shipmentsOf(auth).getOrder(auth.member, request.params.number);
    },
  );
}
