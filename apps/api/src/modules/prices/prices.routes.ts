/** الأسعار وقياس أداء الفروع */
import {
  decisionBody,
  idParam,
  priceListBody,
  priceListQuery,
  priceListSchema,
  pricePreviewBody,
  pricePreviewSchema,
  priceRequestSchema,
  priceSchema,
  priceSetBody,
  priceSetSchema,
  sharesSchema,
  sharesSetBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { priceExports } from "./prices.exports.ts";
import { PricesService } from "./prices.service.ts";

export const pricesModule: Module = {
  name: "prices",
  register(app, { db, exporter }) {
    const prices = new PricesService(db);
    priceExports(app, exporter, prices);

    app.get(
      "/api/price-lists",
      { onRequest: allow("prices.read"), schema: { response: { 200: z.array(priceListSchema) } } },
      async (request) => prices.listPriceLists(actorOf(request)),
    );
    app.post(
      "/api/price-lists",
      {
        onRequest: allow("prices.write"),
        schema: { body: priceListBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await prices.createPriceList(actorOf(request), request.body.name, metaOf(request))),
    );
    app.get(
      "/api/prices",
      {
        onRequest: allow("prices.read"),
        schema: { querystring: priceListQuery, response: { 200: z.array(priceSchema) } },
      },
      async (request) => prices.listPrices(actorOf(request), request.query),
    );
    app.post(
      "/api/prices",
      {
        onRequest: allow("prices.write"),
        schema: { body: priceSetBody, response: { 201: priceSetSchema } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await prices.setPrice(actorOf(request), request.body, metaOf(request))),
    );
    app.get(
      "/api/price-requests",
      {
        onRequest: allow("prices.read"),
        schema: { response: { 200: z.array(priceRequestSchema) } },
      },
      async (request) => prices.listRequests(actorOf(request)),
    );
    app.post(
      "/api/price-requests/:id/decision",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, body: decisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await prices.decide(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/prices/preview",
      {
        onRequest: allow("prices.write"),
        schema: { body: pricePreviewBody, response: { 200: pricePreviewSchema } },
      },
      async (request) => prices.previewPrice(actorOf(request), request.body),
    );
    app.get(
      "/api/fee-shares",
      { onRequest: allow("prices.read"), schema: { response: { 200: z.array(sharesSchema) } } },
      async (request) => prices.listShares(actorOf(request)),
    );
    app.post(
      "/api/fee-shares",
      {
        onRequest: allow("prices.write"),
        schema: { body: sharesSetBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await prices.setShares(actorOf(request), request.body, metaOf(request))),
    );
  },
};
