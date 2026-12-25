/** المتابعة: مهمة بعد مهمة، ونتيجة كل اتصال، وما يفتحها ويغلقها من حال الشحنة */
import {
  callBody,
  callRequestBody,
  followUpBoardQuery,
  followUpBoardSchema,
  followUpListQuery,
  followUpListSchema,
  nextFollowUpSchema,
  numberParam,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { CallsService } from "./calls.service.ts";
import { FollowUpBoards } from "./follow-up-board.service.ts";
import { followShipments } from "./follow-up-file.ts";
import { FollowUpQueue } from "./follow-up-queue.service.ts";
import { followUpExports } from "./follow-ups.exports.ts";
import { followKeptLong } from "./kept-long.ts";

const HOUR = 3_600_000;

export const followUpsModule: Module = {
  name: "follow-ups",
  register(app, { db, events, exporter, background }) {
    const queue = new FollowUpQueue(db);
    const boards = new FollowUpBoards(db);
    const calls = new CallsService(db, new OperationsService(db, events));
    events.onShipment(followShipments);
    followUpExports(app, exporter, queue, boards);
    background.add({ name: "kept_long", everyMs: HOUR, run: () => followKeptLong(db) });

    app.get(
      "/api/follow-ups",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { querystring: followUpListQuery, response: { 200: followUpListSchema } },
      },
      async (request) => queue.list(actorOf(request), request.query),
    );
    app.get(
      "/api/follow-up-board",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { querystring: followUpBoardQuery, response: { 200: followUpBoardSchema } },
      },
      async (request) => boards.get(actorOf(request), request.query.branchId),
    );
    app.get(
      "/api/follow-ups/mine",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { response: { 200: nextFollowUpSchema } },
      },
      async (request) => queue.mine(actorOf(request)),
    );
    app.post(
      "/api/follow-ups/next",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { response: { 200: nextFollowUpSchema } },
      },
      async (request) => queue.next(actorOf(request), metaOf(request)),
    );
    app.post(
      "/api/follow-ups/release",
      { onRequest: allow("shipments.follow_up"), schema: { response: { 200: ok } } },
      async (request) => {
        await queue.release(actorOf(request));
        return done;
      },
    );
    app.post(
      "/api/shipments/:number/calls",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { params: numberParam, body: callBody, response: { 200: ok } },
      },
      async (request) => {
        await calls.record(actorOf(request), request.params.number, request.body);
        return done;
      },
    );
    app.post(
      "/api/shipments/:number/call-requests",
      {
        onRequest: allow("shipments.carry", "couriers.witness"),
        schema: { params: numberParam, body: callRequestBody, response: { 200: ok } },
      },
      async (request) => {
        await calls.request(actorOf(request), request.params.number, request.body.note);
        return done;
      },
    );
  },
};
