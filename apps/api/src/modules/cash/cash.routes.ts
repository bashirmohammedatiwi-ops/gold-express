/** نقد المندوبين: قائمة اليوم، والعدّ، والفرق */
import {
  cashClosingSchema,
  cashCountBody,
  closingAnswerBody,
  closingListQuery,
  closingListSchema,
  closingWitnessBody,
  courierParam,
  deskQuery,
  deskRowSchema,
  idParam,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { cashExports } from "./cash.exports.ts";
import { ClosingsService } from "./closings.service.ts";
import { cashDesk } from "./desk.ts";

export const cashModule: Module = {
  name: "cash",
  register(app, { db, exporter }) {
    const closings = new ClosingsService(db);
    cashExports(app, exporter, db, closings);
    const closing = { 200: cashClosingSchema };

    app.get(
      "/api/cash-desk",
      {
        onRequest: allow("cash.receive", "couriers.supervise", "money.read"),
        schema: { querystring: deskQuery, response: { 200: z.array(deskRowSchema) } },
      },
      async (request) => cashDesk(db, actorOf(request), request.query.branchId),
    );
    app.post(
      "/api/couriers/:courierId/cash-counts",
      {
        onRequest: allow("cash.receive"),
        schema: { params: courierParam, body: cashCountBody, response: closing },
      },
      async (request) => {
        const { params, body } = request;
        return closings.count(actorOf(request), params.courierId, body.notes, metaOf(request));
      },
    );
    app.get(
      "/api/cash-closings",
      {
        onRequest: allow("cash.receive", "couriers.supervise", "money.read"),
        schema: { querystring: closingListQuery, response: { 200: closingListSchema } },
      },
      async (request) => closings.list(actorOf(request), request.query),
    );
    app.get(
      "/api/cash-closings/:id",
      {
        // المندوب يفتح إقفاله هو، والسيرفر يفحص ذلك
        onRequest: allow("cash.receive", "couriers.supervise", "money.read", "shipments.carry"),
        schema: { params: idParam, response: closing },
      },
      async (request) => closings.get(actorOf(request), request.params.id),
    );
    app.post(
      "/api/cash-closings/:id/counts",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: idParam, body: cashCountBody, response: closing },
      },
      async (request) => {
        const { params, body } = request;
        return closings.countAsWitness(actorOf(request), params.id, body.notes, metaOf(request));
      },
    );
    app.post(
      "/api/cash-closings/:id/answer",
      {
        onRequest: allow("shipments.carry"),
        schema: { params: idParam, body: closingAnswerBody, response: closing },
      },
      async (request) => {
        const { params, body } = request;
        return closings.answer(actorOf(request), params.id, body.answer, metaOf(request));
      },
    );
    app.post(
      "/api/cash-closings/:id/witness",
      {
        onRequest: allow("couriers.supervise"),
        schema: { params: idParam, body: closingWitnessBody, response: closing },
      },
      async (request) => {
        const { params, body } = request;
        return closings.witness(actorOf(request), params.id, body.note, metaOf(request));
      },
    );
  },
};
