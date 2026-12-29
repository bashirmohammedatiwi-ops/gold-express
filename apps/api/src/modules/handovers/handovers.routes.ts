/** الاستلام من التجار وتسليم رواجعهم: الطلب، والعد، وتأكيد التاجر */
import {
  courierRowsQuery,
  handoverBackBody,
  handoverCodeBody,
  handoverListQuery,
  handoverListSchema,
  handoverReceiverBody,
  handoverSchema,
  idParam,
  ownHandoverAnswerBody,
  ownHandoverFlawBody,
  ownHandoverListQuery,
  ownHandoverListSchema,
  ownHandoverSchema,
  ownHandoverWorkSchema,
  ownParcelSchema,
  ownPickupBody,
  pickupBody,
  pickupCountBody,
  pickupCourierBody,
  pickupListQuery,
  pickupListSchema,
  pickupMissBody,
  pickupTimeBody,
  readyParcelsQuery,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, created, done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { listHandovers } from "./handover-view.ts";
import { handoverExports, ownHandoverExports } from "./handovers.exports.ts";
import { HandoversService } from "./handovers.service.ts";
import { OwnHandoversService } from "./own-handovers.service.ts";
import { readyParcels } from "./own-parcels.ts";
import { pickupCheckRoutes } from "./pickup-checks.routes.ts";
import { followHandover } from "./pickup-checks.ts";
import { listPickups } from "./pickup-view.ts";
import { PickupsService } from "./pickups.service.ts";
import { HANDOVER_READERS, HANDOVER_WORKERS } from "./readers.ts";

const byId = { params: idParam };
const one = { 200: handoverSchema };

export const handoversModule: Module = {
  name: "handovers",
  register(app, { db, events, exporter, memberExporter }) {
    const operations = new OperationsService(db, events);
    const pickups = new PickupsService(db);
    const handovers = new HandoversService(db, operations);
    const own = new OwnHandoversService(db, operations);
    branchRoutes(app, db, pickups, handovers);
    courierRoutes(app, pickups, handovers);
    ownRoutes(app, db, pickups, own);
    pickupCheckRoutes(app, db, handovers);
    handoverExports(app, exporter, db, handovers);
    ownHandoverExports(app, memberExporter, own);
    events.onShipment(followHandover);
  },
};

function branchRoutes(app: App, db: Db, pickups: PickupsService, handovers: HandoversService) {
  const reads = allow(...HANDOVER_READERS);
  const works = allow(...HANDOVER_WORKERS);
  app.get(
    "/api/pickups",
    {
      onRequest: reads,
      schema: { querystring: pickupListQuery, response: { 200: pickupListSchema } },
    },
    async (request) => listPickups(db, actorOf(request), request.query),
  );
  app.get(
    "/api/pickups/options",
    {
      onRequest: works,
      schema: {
        querystring: courierRowsQuery.extend({ day: z.iso.date().optional() }),
        response: {
          200: z.object({
            times: z.array(pickupTimeBody),
            couriers: z.array(
              z.object({ courierId: z.uuid(), courierName: z.string(), onLeave: z.boolean() }),
            ),
          }),
        },
      },
    },
    async (request) => pickups.options(actorOf(request), request.query.branchId, request.query.day),
  );
  app.post(
    "/api/pickups",
    { onRequest: works, schema: { body: pickupBody, response: { 201: created } } },
    async (request, reply) =>
      reply.status(201).send(await pickups.askFor(actorOf(request), request.body, metaOf(request))),
  );
  app.put(
    "/api/pickups/:id/courier",
    {
      onRequest: works,
      schema: { ...byId, body: pickupCourierBody, response: { 200: ok } },
    },
    async (request) => {
      await pickups.assign(actorOf(request), request.params.id, request.body.courierId);
      return done;
    },
  );
  app.put(
    "/api/pickups/:id/time",
    { onRequest: works, schema: { ...byId, body: pickupTimeBody, response: { 200: ok } } },
    async (request) => {
      await pickups.move(actorOf(request), request.params.id, request.body);
      return done;
    },
  );
  app.post(
    "/api/pickups/:id/cancel",
    { onRequest: works, schema: { ...byId, response: { 200: ok } } },
    async (request) => {
      await pickups.cancel(actorOf(request), request.params.id);
      return done;
    },
  );
  app.get(
    "/api/handovers",
    {
      onRequest: reads,
      schema: { querystring: handoverListQuery, response: { 200: handoverListSchema } },
    },
    async (request) => listHandovers(db, actorOf(request), request.query),
  );
  app.put(
    "/api/handovers/:id/courier",
    {
      onRequest: allow("shipments.store"),
      schema: { ...byId, body: pickupCourierBody, response: one },
    },
    async (request) =>
      handovers.giveTo(actorOf(request), request.params.id, request.body.courierId),
  );
}

/** يستعملها تطبيق المندوب. والمخزن ينهي راجعاً سلّمه بنفسه */
function courierRoutes(app: App, pickups: PickupsService, handovers: HandoversService) {
  const carries = allow("shipments.carry");
  const either = allow("shipments.carry", "shipments.store");
  const confirms = allow("shipments.carry", ...HANDOVER_WORKERS);
  app.post(
    "/api/pickups/:id/set-out",
    { onRequest: carries, schema: { ...byId, response: { 200: ok } } },
    async (request) => {
      await pickups.setOut(actorOf(request), request.params.id);
      return done;
    },
  );
  app.post(
    "/api/pickups/:id/miss",
    { onRequest: carries, schema: { ...byId, body: pickupMissBody, response: { 200: ok } } },
    async (request) => {
      await pickups.miss(actorOf(request), request.params.id, request.body.reason);
      return done;
    },
  );
  app.post(
    "/api/handovers",
    { onRequest: carries, schema: { body: pickupCountBody, response: { 201: created } } },
    async (request, reply) =>
      reply.status(201).send(await handovers.startPickup(actorOf(request), request.body)),
  );
  app.post(
    "/api/handovers/by-label",
    { onRequest: carries, schema: { body: handoverCodeBody, response: { 201: created } } },
    async (request, reply) =>
      reply.status(201).send(await handovers.startByLabel(actorOf(request), request.body.code)),
  );
  app.get(
    "/api/handovers/:id",
    {
      onRequest: allow("shipments.carry", ...HANDOVER_READERS),
      schema: { ...byId, response: one },
    },
    async (request) => handovers.get(actorOf(request), request.params.id),
  );
  app.post(
    "/api/handovers/:id/items",
    { onRequest: carries, schema: { ...byId, body: handoverCodeBody, response: one } },
    async (request) => handovers.scan(actorOf(request), request.params.id, request.body.code),
  );
  app.post(
    "/api/handovers/:id/items/remove",
    { onRequest: carries, schema: { ...byId, body: handoverCodeBody, response: one } },
    async (request) => handovers.unscan(actorOf(request), request.params.id, request.body.code),
  );
  app.post(
    "/api/handovers/:id/send",
    { onRequest: carries, schema: { ...byId, response: one } },
    async (request) => handovers.send(actorOf(request), request.params.id),
  );
  app.post(
    "/api/handovers/:id/without-app",
    { onRequest: confirms, schema: { ...byId, body: handoverReceiverBody, response: one } },
    async (request) =>
      handovers.withoutApp(
        actorOf(request),
        request.params.id,
        request.body.receiverName,
        metaOf(request),
      ),
  );
  app.post(
    "/api/handovers/:id/call-off",
    { onRequest: either, schema: { ...byId, body: handoverBackBody, response: one } },
    async (request) =>
      handovers.callOff(actorOf(request), request.params.id, request.body.note, metaOf(request)),
  );
}

function ownRoutes(app: App, db: Db, pickups: PickupsService, own: OwnHandoversService) {
  const hands = allowMember("shipments.handover");
  const base = "/api/merchant-app";
  app.get(
    `${base}/handover-work`,
    { onRequest: hands, schema: { response: { 200: ownHandoverWorkSchema } } },
    async (request) => own.work(memberOf(request)),
  );
  app.get(
    `${base}/ready-parcels`,
    {
      onRequest: hands,
      schema: { querystring: readyParcelsQuery, response: { 200: z.array(ownParcelSchema) } },
    },
    async (request) => readyParcels(db, memberOf(request), request.query.storeId ?? null),
  );
  app.post(
    `${base}/pickups`,
    { onRequest: hands, schema: { body: ownPickupBody, response: { 201: created } } },
    async (request, reply) =>
      reply
        .status(201)
        .send(await pickups.askOwn(memberOf(request), request.body, metaOf(request))),
  );
  app.put(
    `${base}/pickups/:id`,
    { onRequest: hands, schema: { ...byId, body: pickupTimeBody, response: { 200: ok } } },
    async (request) => {
      await pickups.moveOwn(memberOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
  app.post(
    `${base}/pickups/:id/cancel`,
    { onRequest: hands, schema: { ...byId, response: { 200: ok } } },
    async (request) => {
      await pickups.cancelOwn(memberOf(request), request.params.id, metaOf(request));
      return done;
    },
  );
  app.get(
    `${base}/handovers`,
    {
      onRequest: hands,
      schema: { querystring: ownHandoverListQuery, response: { 200: ownHandoverListSchema } },
    },
    async (request) => own.list(memberOf(request), request.query),
  );
  app.get(
    `${base}/handovers/:id`,
    { onRequest: hands, schema: { ...byId, response: { 200: ownHandoverSchema } } },
    async (request) => own.get(memberOf(request), request.params.id),
  );
  app.post(
    `${base}/handovers/:id/answer`,
    {
      onRequest: hands,
      schema: { ...byId, body: ownHandoverAnswerBody, response: { 200: ownHandoverSchema } },
    },
    async (request) =>
      own.answer(memberOf(request), request.params.id, request.body, metaOf(request)),
  );
  app.post(
    `${base}/handovers/:id/objections`,
    {
      onRequest: hands,
      schema: { ...byId, body: ownHandoverFlawBody, response: { 200: ownHandoverSchema } },
    },
    async (request) =>
      own.object(memberOf(request), request.params.id, request.body, metaOf(request)),
  );
}
