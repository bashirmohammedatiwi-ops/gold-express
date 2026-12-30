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
  releaseFollowUpBody,
  takeFollowUpBody,
} from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { AppError } from "../../lib/errors.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { CallsService } from "./calls.service.ts";
import { FollowUpBoards } from "./follow-up-board.service.ts";
import { followShipments } from "./follow-up-file.ts";
import { FollowUpQueue } from "./follow-up-queue.service.ts";
import { followUpExports } from "./follow-ups.exports.ts";
import { followKeptLong } from "./kept-long.ts";

function worker(request: FastifyRequest, expectedUserId?: string) {
  const actor = actorOf(request);
  if (expectedUserId !== undefined && expectedUserId !== actor.id) {
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح المتابعة من جديد");
  }
  return actor;
}

const workerHeaders = z.looseObject({ "x-expected-user-id": z.uuid().optional() });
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
        schema: {
          headers: workerHeaders,
          querystring: followUpListQuery,
          response: { 200: followUpListSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return queue.list(worker(request, request.headers["x-expected-user-id"]), request.query);
      },
    );
    app.get(
      "/api/follow-up-board",
      {
        onRequest: allow("shipments.follow_up"),
        schema: {
          headers: workerHeaders,
          querystring: followUpBoardQuery,
          response: { 200: followUpBoardSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return boards.get(
          worker(request, request.headers["x-expected-user-id"]),
          request.query.branchId,
        );
      },
    );
    app.get(
      "/api/follow-ups/mine",
      {
        onRequest: allow("shipments.follow_up"),
        schema: {
          headers: workerHeaders,
          response: { 200: nextFollowUpSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return queue.mine(worker(request, request.headers["x-expected-user-id"]));
      },
    );
    app.post(
      "/api/follow-ups/next",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { body: takeFollowUpBody, response: { 200: nextFollowUpSchema } },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return queue.next(worker(request, request.body?.expectedUserId), metaOf(request));
      },
    );
    app.post(
      "/api/follow-ups/release",
      {
        onRequest: allow("shipments.follow_up"),
        schema: {
          body: releaseFollowUpBody,
          response: { 200: ok.extend({ state: nextFollowUpSchema.optional() }) },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const { expectedUserId, expectedTaskId, expectedHeldUntil, includeState } =
          request.body ?? {};
        const state = await queue.release(
          worker(request, expectedUserId),
          expectedTaskId,
          expectedHeldUntil,
          includeState,
        );
        return state ? { ...done, state } : done;
      },
    );
    app.post(
      "/api/shipments/:number/calls",
      {
        onRequest: allow("shipments.follow_up"),
        schema: { params: numberParam, body: callBody, response: { 200: ok } },
      },
      async (request) => {
        await calls.record(
          worker(request, request.body.expectedUserId),
          request.params.number,
          request.body,
        );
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
