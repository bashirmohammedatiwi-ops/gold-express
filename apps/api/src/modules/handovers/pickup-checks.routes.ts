/** ما وقف خارج عدد الاستلام: المندوب يصوّره، والتاجر أو المدير يجيب عنه */
import {
  asideBody,
  handoverSchema,
  idParam,
  numberParam,
  packingAgreedBody,
  packingCheckBody,
  pickupCheckAnswerBody,
  shipmentPickupCheckSchema,
  valueCheckBody,
  valueCheckSchema,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, ok } from "../../http/module.ts";
import type { HandoversService } from "./handovers.service.ts";
import { PickupChecksService } from "./pickup-checks.service.ts";

const byId = { params: idParam };
const one = { 200: handoverSchema };

export function pickupCheckRoutes(app: App, db: Db, handovers: HandoversService): void {
  courierRoutes(app, handovers);
  answerRoutes(app, new PickupChecksService(db));
}

function courierRoutes(app: App, handovers: HandoversService): void {
  const carries = allow("shipments.carry");
  app.post(
    "/api/handovers/:id/packing",
    { onRequest: carries, schema: { ...byId, body: packingCheckBody, response: one } },
    async (request) => handovers.askPacking(actorOf(request), request.params.id, request.body),
  );
  app.post(
    "/api/handovers/:id/packing/agreed",
    { onRequest: carries, schema: { ...byId, body: packingAgreedBody, response: one } },
    async (request) => {
      const { number, receiverName } = request.body;
      return handovers.packingAgreed(actorOf(request), request.params.id, number, receiverName);
    },
  );
  app.post(
    "/api/handovers/:id/value",
    { onRequest: carries, schema: { ...byId, body: valueCheckBody, response: one } },
    async (request) => handovers.askManager(actorOf(request), request.params.id, request.body),
  );
  app.post(
    "/api/handovers/:id/leave",
    { onRequest: carries, schema: { ...byId, body: asideBody, response: one } },
    async (request) => handovers.leave(actorOf(request), request.params.id, request.body.number),
  );
}

function answerRoutes(app: App, checks: PickupChecksService): void {
  const approves = allow("pickups.approve");
  app.get(
    "/api/pickup-checks",
    { onRequest: approves, schema: { response: { 200: z.array(valueCheckSchema) } } },
    async (request) => checks.waiting(actorOf(request)),
  );
  app.post(
    "/api/pickup-checks/:id",
    {
      onRequest: approves,
      schema: { ...byId, body: pickupCheckAnswerBody, response: { 200: ok } },
    },
    async (request) => {
      const { id } = request.params;
      await checks.decide(actorOf(request), id, request.body.agrees, metaOf(request));
      return done;
    },
  );
  app.get(
    "/api/shipments/:number/pickup-checks",
    {
      onRequest: allow("shipments.read"),
      schema: { params: numberParam, response: { 200: z.array(shipmentPickupCheckSchema) } },
    },
    async (request) => checks.ofShipment(actorOf(request), request.params.number),
  );
  app.post(
    "/api/merchant-app/pickup-checks/:id",
    {
      onRequest: allowMember("shipments.handover"),
      schema: { ...byId, body: pickupCheckAnswerBody, response: { 200: ok } },
    },
    async (request) => {
      const { id } = request.params;
      await checks.answerPacking(memberOf(request), id, request.body.agrees, metaOf(request));
      return done;
    },
  );
}
