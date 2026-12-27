/** الأسعار وقياس أداء الفروع */
import {
  decisionBody,
  idParam,
  priceFileQuery,
  priceListBody,
  priceListQuery,
  priceListSchema,
  pricePreviewBody,
  pricePreviewSchema,
  priceRequestSchema,
  priceSchema,
  priceSetBody,
  priceSetSchema,
  SETUP_FILE_LABELS,
  SETUP_LIMITS,
  setupResultSchema,
  setupTemplate,
  sharesSchema,
  sharesSetBody,
} from "@dahab/shared";
import { z } from "zod";
import { sendFile } from "../../exports/exporter.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { templateDocument } from "../../lib/tables/setup-file.ts";
import { priceExports } from "./prices.exports.ts";
import { PricesService } from "./prices.service.ts";

export const pricesModule: Module = {
  name: "prices",
  register(app, { db, exporter, renderer }) {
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
      "/api/prices/template",
      { onRequest: allow("prices.write"), schema: {} },
      async (_request, reply) => {
        const document = templateDocument(SETUP_FILE_LABELS.prices, setupTemplate("prices"));
        const { bytes } = await renderer.render(document, "xlsx");
        return sendFile(reply, { bytes, fileName: "قالب الأسعار.xlsx" });
      },
    );
    app.put(
      "/api/prices/file",
      {
        onRequest: allow("prices.write"),
        bodyLimit: SETUP_LIMITS.bytes,
        config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
        schema: { querystring: priceFileQuery, response: { 200: setupResultSchema } },
      },
      async (request) => {
        const { query, body: bytes } = request;
        if (!Buffer.isBuffer(bytes)) throw invalidField("file", "أرسل ملفاً");
        return prices.receiveFile(actorOf(request), { ...query, bytes }, metaOf(request));
      },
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
