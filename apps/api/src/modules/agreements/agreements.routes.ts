/** الأسعار المتفق عليها مع التجار، وأقل سعر مسموح فيها */
import {
  agreementBody,
  agreementCountsSchema,
  agreementEndBody,
  agreementFileSchema,
  agreementListQuery,
  agreementListSchema,
  decisionBody,
  floorRequestSchema,
  idParam,
  priceFloorBody,
  priceFloorSchema,
  priceFloorSetSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { agreementExports } from "./agreements.exports.ts";
import { AgreementsService } from "./agreements.service.ts";
import { PriceFloorsService } from "./price-floors.service.ts";

export const agreementsModule: Module = {
  name: "agreements",
  register(app, { db, exporter }) {
    const agreements = new AgreementsService(db);
    const floors = new PriceFloorsService(db);
    agreementExports(app, exporter, agreements, floors);

    app.get(
      "/api/agreements",
      {
        onRequest: allow("prices.read"),
        schema: { querystring: agreementListQuery, response: { 200: agreementListSchema } },
      },
      async (request) => agreements.list(actorOf(request), request.query),
    );
    app.get(
      "/api/agreements/counts",
      { onRequest: allow("prices.read"), schema: { response: { 200: agreementCountsSchema } } },
      async (request) => agreements.counts(actorOf(request)),
    );
    app.get(
      "/api/agreements/:id",
      {
        onRequest: allow("prices.read"),
        schema: { params: idParam, response: { 200: agreementFileSchema } },
      },
      async (request) => agreements.file(actorOf(request), request.params.id),
    );
    app.post(
      "/api/agreements",
      {
        onRequest: allow("agreements.propose"),
        schema: { body: agreementBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await agreements.propose(actorOf(request), request.body, metaOf(request))),
    );
    app.post(
      "/api/agreements/:id/decision",
      {
        onRequest: allow("agreements.propose", "agreements.approve", "prices.write"),
        schema: { params: idParam, body: decisionBody, response: { 200: ok } },
      },
      async (request) => {
        await agreements.decide(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/agreements/:id/end",
      {
        onRequest: allow("agreements.approve", "prices.write"),
        schema: { params: idParam, body: agreementEndBody, response: { 200: ok } },
      },
      async (request) => {
        await agreements.end(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/price-floors",
      { onRequest: allow("prices.read"), schema: { response: { 200: z.array(priceFloorSchema) } } },
      async (request) => floors.list(actorOf(request)),
    );
    app.put(
      "/api/price-floors",
      {
        onRequest: allow("prices.write"),
        schema: { body: priceFloorBody, response: { 200: priceFloorSetSchema } },
      },
      async (request) => floors.set(actorOf(request), request.body, metaOf(request)),
    );
    app.get(
      "/api/floor-requests",
      {
        onRequest: allow("prices.read"),
        schema: { response: { 200: z.array(floorRequestSchema) } },
      },
      async (request) => floors.listRequests(actorOf(request)),
    );
    app.post(
      "/api/floor-requests/:id/decision",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, body: decisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await floors.decide(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};
