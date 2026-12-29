/** البحوث المحفوظة فوق قائمة الشحنات */
import { idParam, savedSearchBody, savedSearchSchema } from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { SavedSearchesService } from "./saved-searches.service.ts";

export const savedSearchesModule: Module = {
  name: "saved-searches",
  register(app, { db }) {
    const searches = new SavedSearchesService(db);

    app.get(
      "/api/saved-searches",
      {
        onRequest: allow("shipments.read"),
        schema: { response: { 200: z.array(savedSearchSchema) } },
      },
      async (request) => searches.list(actorOf(request)),
    );
    app.post(
      "/api/saved-searches",
      {
        onRequest: allow("shipments.read"),
        schema: { body: savedSearchBody, response: { 201: savedSearchSchema } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await searches.save(actorOf(request), request.body, metaOf(request))),
    );
    app.delete(
      "/api/saved-searches/:id",
      {
        onRequest: allow("shipments.read"),
        schema: { params: idParam, response: { 200: ok } },
      },
      async (request) => {
        await searches.remove(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
  },
};
