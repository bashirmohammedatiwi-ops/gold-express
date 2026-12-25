/** طلبات التغيير في الشحنات. تطبيق التاجر والمندوب يمران من هنا عندما يُبنيان */
import {
  changeAnswerBody,
  changeBody,
  changeListQuery,
  changeListSchema,
  idParam,
  numberParam,
  shipmentChangesSchema,
} from "@dahab/shared";
import { actorOf, allow } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { changeClock } from "./change-clock.ts";
import { CHANGE_READERS } from "./change-rules.ts";
import { ChangeViewService } from "./change-view.service.ts";
import { changeExports } from "./changes.exports.ts";
import { ChangesService } from "./changes.service.ts";
import { followCustody } from "./follow-custody.ts";

const MINUTE = 60_000;

export const changesModule: Module = {
  name: "changes",
  register(app, { db, events, exporter, background }) {
    const view = new ChangeViewService(db);
    const changes = new ChangesService(db, events, new OperationsService(db, events));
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
