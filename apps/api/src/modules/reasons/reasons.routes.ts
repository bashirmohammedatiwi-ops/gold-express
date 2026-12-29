/** أسباب عدم التسليم والتأجيل، وما يحدث بعدها وحده */
import {
  courierReasonsSchema,
  idParam,
  reasonAddBody,
  reasonChangeBody,
  reasonSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf, ready } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { runAutomaticSteps } from "./automatic-run.ts";
import { reasonsExport } from "./reasons.exports.ts";
import { ReasonsService, reasonsForCourier } from "./reasons.service.ts";

export const reasonsModule: Module = {
  name: "reasons",
  register(app, { db, events, exporter, background }) {
    const reasons = new ReasonsService(db);
    const operations = new OperationsService(db, events);
    background.add({
      ...{ name: "automatic_steps", everyMs: 60_000 },
      run: () => runAutomaticSteps(db, operations),
    });
    reasonsExport(app, exporter, reasons);

    app.get(
      "/api/reasons",
      // يختار منها كل من يسجل نتيجة زيارة
      { onRequest: ready, schema: { response: { 200: z.array(reasonSchema) } } },
      async (request) => reasons.list(actorOf(request)),
    );
    app.post(
      "/api/reasons",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: reasonAddBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply.status(201).send(await reasons.add(actorOf(request), request.body, metaOf(request))),
    );
    app.put(
      "/api/reasons/:id",
      {
        onRequest: allow("work_rules.write"),
        schema: { params: idParam, body: reasonChangeBody, response: { 200: ok } },
      },
      async (request) => {
        await reasons.change(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/courier-app/reasons",
      {
        onRequest: allow("shipments.carry"),
        schema: { response: { 200: courierReasonsSchema } },
      },
      async (request) => db.asActor(actorOf(request), reasonsForCourier),
    );
  },
};
