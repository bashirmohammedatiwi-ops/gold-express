/** تحميل الموظفين. صاحب الإجراء يفتح ما يخصه ويرد عليه بلا أي صلاحية */
import {
  chargeBody,
  chargeDetailSchema,
  chargeListQuery,
  chargeListSchema,
  chargeSchema,
  chargeStepBody,
  idParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf, ready } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { CHARGE_READERS } from "./charge-rules.ts";
import { listCharges, myCharges, readCharge } from "./charge-view.ts";
import { chargeExports } from "./charges.exports.ts";
import { ChargesService } from "./charges.service.ts";

const MINUTE = 60_000;

export const chargesModule: Module = {
  name: "charges",
  register(app, { db, exporter, background }) {
    const charges = new ChargesService(db);
    chargeExports(app, exporter, db);
    background.add({ name: "charge_deadlines", everyMs: MINUTE, run: () => charges.tick() });

    app.get(
      "/api/charges",
      {
        onRequest: allow(...CHARGE_READERS),
        schema: { querystring: chargeListQuery, response: { 200: chargeListSchema } },
      },
      async (request) => listCharges(db, actorOf(request), request.query),
    );
    app.get(
      "/api/my-charges",
      { onRequest: ready, schema: { response: { 200: z.array(chargeSchema) } } },
      async (request) => myCharges(db, actorOf(request)),
    );
    app.get(
      "/api/charges/:id",
      { onRequest: ready, schema: { params: idParam, response: { 200: chargeDetailSchema } } },
      async (request) => readCharge(db, actorOf(request), request.params.id),
    );
    app.post(
      "/api/cases/:id/charges",
      {
        onRequest: allow("differences.decide"),
        schema: { params: idParam, body: chargeBody, response: { 201: created } },
      },
      async (request, reply) => {
        const { params, body } = request;
        const id = await charges.open(actorOf(request), params.id, body, metaOf(request));
        return reply.status(201).send({ id });
      },
    );
    app.post(
      "/api/charges/:id/steps",
      {
        onRequest: ready,
        schema: { params: idParam, body: chargeStepBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await charges.step(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};
