/** الشحنات وعملياتها */
import {
  addParcelBody,
  goodsAskedQuery,
  goodsAskedSchema,
  internalNoteBody,
  numberParam,
  OPERATION_PERMISSIONS,
  operationBody,
  operationResultSchema,
  PHOTO_LIMITS,
  parcelPhotoQuery,
  phonesSchema,
  photoSchema,
  quoteBody,
  quoteSchema,
  shipmentCreateBody,
  shipmentFiltersQuery,
  shipmentListQuery,
  shipmentListSchema,
  shipmentSchema,
  shipmentSelectionBody,
  shipmentSelectionSchema,
  shipmentTotalsSchema,
  shipmentUpdateBody,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { verifySelectionOwner } from "../dispatch/selection-owner.ts";
import { GoodsPhotos } from "./goods-photos.ts";
import { writeNote } from "./internal-note.ts";
import { OperationsService } from "./operations.service.ts";
import { shareWithOrder } from "./order-parcels.ts";
import { paperListExport } from "./paper-list.ts";
import { ShipmentReader } from "./shipment-reader.service.ts";
import { ShipmentWriter } from "./shipment-writer.service.ts";
import { shipmentExports } from "./shipments.exports.ts";

export const shipmentsModule: Module = {
  name: "shipments",
  register(app, { db, events, exporter, photos }) {
    const reader = new ShipmentReader(db);
    const writer = new ShipmentWriter(db, events);
    const operations = new OperationsService(db, events);
    events.onShipment(shareWithOrder(events));
    shipmentExports(app, exporter, reader);
    paperListExport(app, exporter, db);

    app.get(
      "/api/shipments",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: shipmentListQuery, response: { 200: shipmentListSchema } },
      },
      async (request) => reader.list(actorOf(request), request.query),
    );
    app.get(
      "/api/shipments/totals",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: shipmentFiltersQuery, response: { 200: shipmentTotalsSchema } },
      },
      async (request) => reader.totals(actorOf(request), request.query),
    );
    app.post(
      "/api/shipments/selection",
      {
        onRequest: allow("shipments.read"),
        schema: {
          querystring: shipmentFiltersQuery,
          body: shipmentSelectionBody,
          response: { 200: shipmentSelectionSchema },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        verifySelectionOwner(actor.id, request.body.expectedUserId);
        return reader.selection(actor, request.query, request.body.numbers);
      },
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
      "/api/shipments/asked",
      {
        onRequest: allow("shipments.write"),
        schema: { querystring: goodsAskedQuery, response: { 200: goodsAskedSchema } },
      },
      async (request) => {
        const { merchantId, storeId = null } = request.query;
        return writer.asked(actorOf(request), { merchantId, storeId });
      },
    );
    const goodsPhotos = new GoodsPhotos(db, photos);
    app.post(
      "/api/shipments/photos",
      {
        onRequest: allow("shipments.write"),
        // من كاميرا أو جهاز المكتب، ولا يصغّرها أحد قبلنا
        bodyLimit: PHOTO_LIMITS.paperBytes,
        config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
        schema: { querystring: parcelPhotoQuery, response: { 200: photoSchema } },
      },
      async (request) => {
        if (!Buffer.isBuffer(request.body)) throw invalidField("photo", "أرسل صورة");
        const { merchantId, takenAt } = request.query;
        return goodsPhotos.receive(actorOf(request), { merchantId, takenAt, bytes: request.body });
      },
    );
    app.put(
      "/api/shipments/:number/note",
      {
        onRequest: allow("shipments.write", "shipments.follow_up"),
        schema: { params: numberParam, body: internalNoteBody, response: { 200: ok } },
      },
      async (request) => {
        const { number } = request.params;
        await writeNote(db, actorOf(request), number, request.body.note, metaOf(request));
        return done;
      },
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
      async (request) =>
        writer.update(actorOf(request), request.params.number, request.body, metaOf(request)),
    );
    app.post(
      "/api/shipments/:number/parcels",
      {
        onRequest: allow("shipments.write"),
        schema: { params: numberParam, body: addParcelBody, response: { 201: shipmentSchema } },
      },
      async (request, reply) => {
        const { number } = request.params;
        const added = writer.addParcel(actorOf(request), number, request.body, metaOf(request));
        return reply.status(201).send(await added);
      },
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
  },
};
