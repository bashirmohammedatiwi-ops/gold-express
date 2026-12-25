/** المناطق */
import { areaCreateBody, areaSchema, areaUpdateBody, idParam } from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { areaExports } from "./areas.exports.ts";
import { AreasService } from "./areas.service.ts";

export const areasModule: Module = {
  name: "areas",
  register(app, { db, exporter }) {
    const areas = new AreasService(db);
    areaExports(app, exporter, areas);

    app.get(
      "/api/areas",
      { onRequest: allow("branches.read"), schema: { response: { 200: z.array(areaSchema) } } },
      async (request) => areas.list(actorOf(request)),
    );
    app.post(
      "/api/areas",
      {
        onRequest: allow("prices.write"),
        schema: { body: areaCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply.status(201).send(await areas.create(actorOf(request), request.body, metaOf(request))),
    );
    app.patch(
      "/api/areas/:id",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, body: areaUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await areas.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
  },
};
