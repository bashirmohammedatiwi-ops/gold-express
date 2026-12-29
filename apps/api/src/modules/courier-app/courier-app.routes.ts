/** ما يخص تطبيق المندوب وحده. موافقته وطلب المبلغ وجوابه عن التغيير في أقسامها */
import {
  courierAppDaySchema,
  courierResultsBody,
  courierResultsSchema,
  courierTeamSchema,
  givenToTeamSchema,
  giveToTeamBody,
  idParam,
  namedStopSchema,
  objectionBody,
  ownDaysQuery,
  ownDaysSchema,
  shownBody,
  shownParam,
  shownSchema,
  withColleagueSchema,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { ChangeWriter } from "../changes/change-writer.ts";
import { hideParcel, showParcel, takeOver, withColleague } from "../courier-days/staying.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { courierAccountExports } from "./courier-app.exports.ts";
import { objectToShortage, ownDays } from "./own-account.ts";
import { viewOwnDay } from "./own-day.ts";
import { CourierResultsService } from "./results.service.ts";
import { giveToTeam, viewTeam } from "./team.ts";

export const courierAppModule: Module = {
  name: "courier-app",
  register(app, { db, config, events, exporter }) {
    courierAccountExports(app, exporter, db);
    const secret = config.SECRETS_KEYS[0];
    const links = { secret, trackingBase: trackingBase(config) };
    const operations = new OperationsService(db, events);
    const results = new CourierResultsService(
      db,
      operations,
      new ChangeWriter(events, operations),
      secret,
    );

    app.get(
      "/api/courier-app/day",
      { onRequest: allow("shipments.carry"), schema: { response: { 200: courierAppDaySchema } } },
      async (request) => {
        const actor = actorOf(request);
        return db.asActor(actor, (tx) => viewOwnDay(tx, actor, links));
      },
    );
    app.get(
      "/api/courier-app/days",
      {
        onRequest: allow("shipments.carry"),
        schema: { querystring: ownDaysQuery, response: { 200: ownDaysSchema } },
      },
      async (request) => {
        const actor = actorOf(request);
        return db.asActor(actor, (tx) => ownDays(tx, actor, request.query.cursor));
      },
    );
    app.post(
      "/api/courier-app/closings/:id/objection",
      {
        onRequest: allow("shipments.carry"),
        schema: { params: idParam, body: objectionBody, response: { 200: ok } },
      },
      async (request) => {
        const actor = actorOf(request);
        const { params, body } = request;
        await db.asActor(actor, (tx) =>
          objectToShortage(tx, actor, params.id, body.note, metaOf(request)),
        );
        return done;
      },
    );
    app.post(
      "/api/courier-app/results",
      {
        onRequest: allow("shipments.carry"),
        schema: { body: courierResultsBody, response: { 200: courierResultsSchema } },
      },
      async (request) => results.receive(actorOf(request), request.body),
    );
    app.post(
      "/api/courier-app/shown",
      {
        onRequest: allow("shipments.carry"),
        schema: { body: shownBody, response: { 200: shownSchema } },
      },
      async (request) => showParcel(db, actorOf(request), request.body.code),
    );
    app.post(
      "/api/courier-app/taken-over",
      {
        onRequest: allow("shipments.carry"),
        schema: { body: shownBody, response: { 200: namedStopSchema } },
      },
      async (request) => takeOver(db, operations, actorOf(request), request.body.code),
    );
    app.post(
      "/api/courier-app/with-colleague",
      {
        onRequest: allow("shipments.carry"),
        schema: { body: shownBody, response: { 200: withColleagueSchema } },
      },
      async (request) => withColleague(db, operations, actorOf(request), request.body.code),
    );
    app.get(
      "/api/courier-app/team",
      { onRequest: allow("shipments.carry"), schema: { response: { 200: courierTeamSchema } } },
      async (request) => {
        const actor = actorOf(request);
        return db.asActor(actor, (tx) => viewTeam(tx, actor));
      },
    );
    app.post(
      "/api/courier-app/team/give",
      {
        onRequest: allow("shipments.carry"),
        schema: { body: giveToTeamBody, response: { 200: givenToTeamSchema } },
      },
      async (request) => giveToTeam(db, operations, actorOf(request), request.body),
    );
    app.delete(
      "/api/courier-app/shown/:number",
      {
        onRequest: allow("shipments.carry"),
        schema: { params: shownParam, response: { 200: ok } },
      },
      async (request) => {
        await hideParcel(db, actorOf(request), request.params.number);
        return done;
      },
    );
  },
};
