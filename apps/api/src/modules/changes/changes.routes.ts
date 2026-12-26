/** طلبات التغيير في الشحنات، من لوحتنا ومن تطبيق التاجر */
import {
  changeAnswerBody,
  changeBody,
  changeDecisionBody,
  changeListQuery,
  changeListSchema,
  idParam,
  numberParam,
  shipmentChangesSchema,
} from "@dahab/shared";
import { actorOf, allow } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { phoneCodesFor } from "../merchant-team/phone-codes.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { changeClock } from "./change-clock.ts";
import { CHANGE_READERS } from "./change-rules.ts";
import { ChangeViewService } from "./change-view.service.ts";
import { ChangeWriter } from "./change-writer.ts";
import { changeExports } from "./changes.exports.ts";
import { ChangesService } from "./changes.service.ts";
import { followCustody } from "./follow-custody.ts";
import { ownChangeRoutes } from "./own-changes.routes.ts";
import { OwnChangesService } from "./own-changes.service.ts";

const MINUTE = 60_000;

export const changesModule: Module = {
  name: "changes",
  register(app, { db, config, events, exporter, background }) {
    const view = new ChangeViewService(db);
    const operations = new OperationsService(db, events);
    const writer = new ChangeWriter(events, operations);
    const changes = new ChangesService(db, operations, writer);
    ownChangeRoutes(
      app,
      { db, config },
      new OwnChangesService(db, writer, phoneCodesFor(app, db, config)),
    );
    events.onShipment(followCustody);
    changeExports(app, exporter, view);
    background.add({ name: "change_deadlines", everyMs: MINUTE, run: () => changeClock(db) });

    app.get(
      "/api/changes",
      {
        onRequest: allow(...CHANGE_READERS),
        schema: { querystring: changeListQuery, response: { 200: changeListSchema } },
      },
      async (request) => view.list(actorOf(request), request.query),
    );
    app.get(
      "/api/shipments/:number/changes",
      {
        onRequest: allow("shipments.read"),
        schema: { params: numberParam, response: { 200: shipmentChangesSchema } },
      },
      async (request) => view.ofShipment(actorOf(request), request.params.number),
    );
    app.post(
      "/api/shipments/:number/changes",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { params: numberParam, body: changeBody, response: { 200: ok } },
      },
      async (request) => {
        await changes.ask(actorOf(request), request.params.number, request.body);
        return done;
      },
    );
    app.post(
      "/api/changes/:id/decision",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { params: idParam, body: changeDecisionBody, response: { 200: ok } },
      },
      async (request) => {
        await changes.decide(actorOf(request), request.params.id, request.body);
        return done;
      },
    );
    app.post(
      "/api/changes/:id/answer",
      {
        onRequest: allow(
          "shipments.carry",
          "shipments.store",
          "couriers.witness",
          "shipments.follow_up",
        ),
        schema: { params: idParam, body: changeAnswerBody, response: { 200: ok } },
      },
      async (request) => {
        await changes.answer(actorOf(request), request.params.id, request.body);
        return done;
      },
    );
  },
};
