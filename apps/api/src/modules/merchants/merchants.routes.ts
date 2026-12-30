/** التجار ومتاجرهم */
import {
  decisionBody,
  idParam,
  merchantActivitySchema,
  merchantCreateBody,
  merchantFileSchema,
  merchantListQuery,
  merchantListSchema,
  merchantUpdateBody,
  priceListLinkBody,
  storeBody,
  storeUpdateBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { AppError } from "../../lib/errors.ts";
import { merchantActivity } from "./merchant-activity.ts";
import { merchantExports } from "./merchants.exports.ts";
import { MerchantsService } from "./merchants.service.ts";
import { placeRoutes } from "./places.routes.ts";
import { PlacesService } from "./places.service.ts";
import { PriceListLinksService } from "./price-list-links.service.ts";
import { StoresService } from "./stores.service.ts";

export const merchantsModule: Module = {
  name: "merchants",
  register(app, { db, exporter }) {
    const merchants = new MerchantsService(db);
    const stores = new StoresService(db);
    const priceListLinks = new PriceListLinksService(db);
    const places = new PlacesService(db);
    merchantExports(app, db, exporter, merchants, places);
    placeRoutes(app, db, places);

    app.get(
      "/api/merchants",
      {
        onRequest: allow("merchants.read"),
        schema: {
          headers: z.looseObject({ "x-expected-user-id": z.uuid().optional() }),
          querystring: merchantListQuery,
          response: { 200: merchantListSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const actor = actorOf(request);
        const expected = request.headers["x-expected-user-id"];
        if (expected && expected !== actor.id)
          throw new AppError(409, "work_changed", "تغيّر حساب الموظف. أعد فتح قائمة التجار.");
        return merchants.list(actor, request.query);
      },
    );
    app.get(
      "/api/merchants/:id",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: merchantFileSchema } },
      },
      async (request) => merchants.file(actorOf(request), request.params.id),
    );
    app.get(
      "/api/merchants/:id/activity",
      {
        onRequest: allow("merchants.read"),
        schema: { params: idParam, response: { 200: merchantActivitySchema } },
      },
      async (request) => merchantActivity(db, actorOf(request), request.params.id),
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
      "/api/merchants/:id/price-list",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, body: priceListLinkBody, response: { 201: created } },
      },
      async (request, reply) => {
        const { params, body } = request;
        const link = await priceListLinks.request(
          actorOf(request),
          params.id,
          body,
          metaOf(request),
        );
        return reply.status(201).send(link);
      },
    );
    app.post(
      "/api/merchants/:id/price-list/decision",
      {
        onRequest: allow("agreements.approve", "prices.write"),
        schema: { params: idParam, body: decisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await priceListLinks.decide(actorOf(request), params.id, body, metaOf(request));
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
