/** الشحنات وعملياتها وملصقاتها */
import {
  labelsQuery,
  numberParam,
  OPERATION_PERMISSIONS,
  operationBody,
  operationResultSchema,
  phonesSchema,
  quoteBody,
  quoteSchema,
  shipmentCreateBody,
  shipmentListQuery,
  shipmentListSchema,
  shipmentSchema,
  shipmentUpdateBody,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { labelsPage } from "./labels-page.ts";
import { OperationsService } from "./operations.service.ts";
import { ShipmentReader } from "./shipment-reader.service.ts";
import { ShipmentWriter } from "./shipment-writer.service.ts";
import { shipmentExports } from "./shipments.exports.ts";

export const shipmentsModule: Module = {
  name: "shipments",
  register(app, { db, config, events, exporter }) {
    const reader = new ShipmentReader(db, config.WEB_ORIGIN);
    const writer = new ShipmentWriter(db, events);
    const operations = new OperationsService(db, events);
    shipmentExports(app, exporter, reader);

    app.get(
      "/api/shipments",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: shipmentListQuery, response: { 200: shipmentListSchema } },
      },
      async (request) => reader.list(actorOf(request), request.query),
    );
    app.post(
      "/api/shipments",
      {
        onRequest: allow("shipments.write"),
        schema: { body: shipmentCreateBody, response: { 201: shipmentSchema } },
      },
      async (request, reply) =>
        reply.status(201).send(await writer.create(actorOf(request), request.body)),
    );
    app.get(
      "/api/shipments/:number",
      {
        onRequest: allow("shipments.read"),
        schema: { params: numberParam, response: { 200: shipmentSchema } },
      },
      async (request) => reader.get(actorOf(request), request.params.number),
    );
    app.patch(
      "/api/shipments/:number",
      {
        onRequest: allow("shipments.read"),
        schema: {
          params: numberParam,
          body: shipmentUpdateBody,
          response: { 200: shipmentSchema },
        },
      },
      async (request) => writer.update(actorOf(request), request.params.number, request.body),
    );
    app.post(
      "/api/shipments/:number/operations",
      {
        onRequest: allow(...OPERATION_PERMISSIONS),
        schema: {
          params: numberParam,
          body: operationBody,
          response: { 200: operationResultSchema },
        },
      },
      async (request) => operations.perform(actorOf(request), request.params.number, request.body),
    );
    app.post(
      "/api/shipments/:number/phones",
      {
        onRequest: allow("shipments.read"),
        schema: { params: numberParam, response: { 200: phonesSchema } },
      },
      async (request) =>
        reader.revealPhones(actorOf(request), request.params.number, metaOf(request)),
    );
    app.post(
      "/api/quotes",
      {
        onRequest: allow("shipments.write"),
        schema: { body: quoteBody, response: { 200: quoteSchema } },
      },
      async (request) => writer.quote(actorOf(request), request.body),
    );
    app.get(
      "/api/labels",
      { onRequest: allow("shipments.read"), schema: { querystring: labelsQuery } },
      async (request, reply) => {
        const labels = await reader.labels(actorOf(request), request.query.numbers);
        return reply
          .type("text/html; charset=utf-8")
          .header(
            "content-security-policy",
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'",
          )
          .header("x-frame-options", "SAMEORIGIN")
          .send(labelsPage(labels));
      },
    );
  },
};
