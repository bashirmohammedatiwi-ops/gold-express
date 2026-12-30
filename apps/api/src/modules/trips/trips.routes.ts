/** الرحلات والأكياس بين الفروع */
import {
  bagCreateBody,
  bagListQuery,
  bagSchema,
  idParam,
  tripCostBody,
  tripCreateBody,
  tripDetailSchema,
  tripListQuery,
  tripListSchema,
  tripNoteBody,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { BagsService } from "./bags.service.ts";
import { changeTripCost } from "./trip-cost.ts";
import { tripExports } from "./trips.exports.ts";
import { followTrips, TripsService } from "./trips.service.ts";

export const tripsModule: Module = {
  name: "trips",
  register(app, { db, events, exporter }) {
    const trips = new TripsService(db, new OperationsService(db, events));
    const bags = new BagsService(db);
    events.onShipment(followTrips);
    tripExports(app, exporter, trips, bags);

    app.get(
      "/api/trips",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: tripListQuery, response: { 200: tripListSchema } },
      },
      async (request) => trips.list(actorOf(request), request.query),
    );
    app.get(
      "/api/trips/:id",
      {
        onRequest: allow("shipments.read"),
        schema: { params: idParam, response: { 200: tripDetailSchema } },
      },
      async (request) => trips.get(actorOf(request), request.params.id),
    );
    app.post(
      "/api/trips",
      {
        onRequest: allow("shipments.store"),
        schema: { body: tripCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply.status(201).send(await trips.open(actorOf(request), request.body, metaOf(request))),
    );
    app.post(
      "/api/trips/:id/leave",
      { onRequest: allow("shipments.store"), schema: { params: idParam, response: { 200: ok } } },
      async (request) => {
        await trips.leave(actorOf(request), request.params.id);
        return done;
      },
    );
    app.post(
      "/api/trips/:id/cancel",
      {
        onRequest: allow("shipments.store"),
        schema: { params: idParam, body: tripNoteBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await trips.cancel(actorOf(request), params.id, body.note, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/trips/:id/close",
      {
        onRequest: allow("shipments.store"),
        schema: {
          params: idParam,
          body: tripNoteBody,
          response: { 200: z.object({ missing: z.number().int() }) },
        },
      },
      async (request) =>
        trips.close(actorOf(request), request.params.id, request.body.note, metaOf(request)),
    );

    app.put(
      "/api/trips/:id/cost",
      {
        onRequest: allow("cash.approve"),
        schema: { params: idParam, body: tripCostBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await changeTripCost(db, actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );

    app.get(
      "/api/bags",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: bagListQuery, response: { 200: z.array(bagSchema) } },
      },
      async (request) => bags.list(actorOf(request), request.query),
    );
    app.post(
      "/api/bags",
      {
        onRequest: allow("shipments.store"),
        schema: {
          body: bagCreateBody,
          response: { 201: bagSchema.pick({ id: true, code: true }) },
        },
      },
      async (request, reply) =>
        reply.status(201).send(await bags.open(actorOf(request), request.body)),
    );
    app.post(
      "/api/bags/:id/unseal",
      { onRequest: allow("shipments.store"), schema: { params: idParam, response: { 200: ok } } },
      async (request) => {
        await bags.unseal(actorOf(request), request.params.id);
        return done;
      },
    );
  },
};
