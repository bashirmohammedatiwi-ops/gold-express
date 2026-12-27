/** ما يفعله الفرع مع الشركة: المخزن يسلّم ويستلم، والمتابعة تسجل ما قالته */
import {
  carrierBatchSchema,
  carrierConfirmBody,
  carrierGiveBody,
  carrierNumberBody,
  carrierParcelsQuery,
  carrierParcelsSchema,
  carrierRecordedSchema,
  carrierResultBody,
  carrierScanBody,
  carrierScannedSchema,
  carrierWaitingSchema,
  carrierWorkQuery,
  carrierWorkSchema,
  idParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { CarrierParcelsService } from "./carrier-parcels.service.ts";
import type { CarrierWorkService } from "./carrier-work.service.ts";

interface Services {
  work: CarrierWorkService;
  parcels: CarrierParcelsService;
}
export function workRoutes(app: App, { work, parcels }: Services): void {
  const stores = allow("shipments.store");
  const batch = { params: idParam, response: { 200: carrierBatchSchema } };
  app.get(
    "/api/carrier-work",
    {
      onRequest: stores,
      schema: { querystring: carrierWorkQuery, response: { 200: carrierWaitingSchema } },
    },
    async (request) => work.waiting(actorOf(request), request.query.branchId),
  );
  app.get(
    "/api/carriers/:id/work",
    {
      onRequest: stores,
      schema: {
        params: idParam,
        querystring: carrierWorkQuery,
        response: { 200: carrierWorkSchema },
      },
    },
    async (request) => work.work(actorOf(request), request.params.id, request.query.branchId),
  );
  app.post(
    "/api/carriers/:id/scan",
    {
      onRequest: stores,
      schema: { params: idParam, body: carrierScanBody, response: { 200: carrierScannedSchema } },
    },
    async (request) => work.scan(actorOf(request), request.params.id, request.body),
  );
  app.post(
    "/api/carriers/:id/returns",
    {
      onRequest: stores,
      schema: {
        params: idParam,
        body: carrierScanBody,
        response: { 200: z.object({ number: z.string(), isReturning: z.boolean() }) },
      },
    },
    async (request) => work.receiveBack(actorOf(request), request.params.id, request.body),
  );
  app.get("/api/carrier-batches/:id", { onRequest: stores, schema: batch }, async (request) =>
    work.batch(actorOf(request), request.params.id),
  );
  app.post(
    "/api/carrier-batches/:id/put-back",
    { onRequest: stores, schema: { ...batch, body: carrierNumberBody } },
    async (request) => work.putBack(actorOf(request), request.params.id, request.body.number),
  );
  app.post(
    "/api/carrier-batches/:id/give",
    { onRequest: stores, schema: { ...batch, body: carrierGiveBody } },
    async (request) => work.give(actorOf(request), request.params.id, request.body.receiverName),
  );
  app.post(
    "/api/carrier-batches/:id/confirm",
    { onRequest: stores, schema: { ...batch, body: carrierConfirmBody } },
    async (request) => work.confirm(actorOf(request), request.params.id, request.body),
  );
  app.get(
    "/api/carriers/:id/parcels",
    {
      onRequest: allow("shipments.store", "shipments.follow_up", "partners.write"),
      schema: {
        params: idParam,
        querystring: carrierParcelsQuery,
        response: { 200: carrierParcelsSchema },
      },
    },
    async (request) => parcels.list(actorOf(request), request.params.id, request.query),
  );
  app.post(
    "/api/carriers/:id/results",
    {
      onRequest: allow("shipments.follow_up"),
      schema: {
        params: idParam,
        body: carrierResultBody,
        response: { 200: carrierRecordedSchema },
      },
    },
    async (request) => parcels.record(actorOf(request), request.params.id, request.body),
  );
}
