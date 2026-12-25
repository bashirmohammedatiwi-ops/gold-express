/** التجار ومتاجرهم */
import {
  idParam,
  merchantCreateBody,
  merchantFileSchema,
  merchantListQuery,
  merchantListSchema,
  merchantUpdateBody,
  storeBody,
  storeUpdateBody,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { merchantExports } from "./merchants.exports.ts";
import { MerchantsService } from "./merchants.service.ts";
import { StoresService } from "./stores.service.ts";

export const merchantsModule: Module = {
  name: "merchants",
  register(app, { db, exporter }) {
    const merchants = new MerchantsService(db);
    const stores = new StoresService(db);
    merchantExports(app, exporter, merchants);

    app.get(
      "/api/merchants",
      {
        onRequest: allow("merchants.read"),
        schema: { querystring: merchantListQuery, response: { 200: merchantListSchema } },
      },
      async (request) => merchants.list(actorOf(request), request.query),
    );
    app.get(
      "/api/merchants/:id",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: merchantFileSchema } },
      },
      async (request) => merchants.file(actorOf(request), request.params.id),
    );
    app.post(
      "/api/merchants",
      {
        onRequest: allow("merchants.write"),
        schema: { body: merchantCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await merchants.create(actorOf(request), request.body, metaOf(request))),
    );
    app.patch(
      "/api/merchants/:id",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, body: merchantUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await merchants.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/merchants/:id/stores",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, body: storeBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(
            await stores.create(actorOf(request), request.params.id, request.body, metaOf(request)),
          ),
    );
    app.patch(
      "/api/stores/:id",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, body: storeUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await stores.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
  },
};
