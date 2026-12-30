/** نقد المندوبين: قائمة اليوم، والعدّ، والفرق */
import {
  cashClosingSchema,
  closingAnswerBody,
  closingListQuery,
  closingListSchema,
  closingWitnessBody,
  courierCountBody,
  courierParam,
  deskQuery,
  deskRowSchema,
  idParam,
} from "@dahab/shared";
import { z } from "zod";
import { allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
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
        schema: {
          headers: moneyHeaders,
          querystring: deskQuery,
          response: { 200: z.array(deskRowSchema) },
        },
      },
      async (request, reply) => cashDesk(db, moneyReader(request, reply), request.query.branchId),
    );
    app.post(
      "/api/couriers/:courierId/cash-counts",
      {
        onRequest: allow("cash.receive"),
        schema: {
          headers: moneyHeaders,
          params: courierParam,
          body: courierCountBody,
          response: closing,
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return closings.count(moneyReader(request, reply), params.courierId, body, metaOf(request));
      },
    );
    app.get(
      "/api/cash-closings",
      {
        onRequest: allow("cash.receive", "couriers.supervise", "money.read"),
        schema: {
          headers: moneyHeaders,
          querystring: closingListQuery,
          response: { 200: closingListSchema },
        },
      },
      async (request, reply) => closings.list(moneyReader(request, reply), request.query),
    );
    app.get(
      "/api/cash-closings/:id",
      {
        // المندوب يفتح إقفاله هو، والسيرفر يفحص ذلك
        onRequest: allow("cash.receive", "couriers.supervise", "money.read", "shipments.carry"),
        schema: { headers: moneyHeaders, params: idParam, response: closing },
      },
      async (request, reply) => closings.get(moneyReader(request, reply), request.params.id),
    );
    app.post(
      "/api/cash-closings/:id/counts",
      {
        onRequest: allow("couriers.supervise"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: courierCountBody,
          response: closing,
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return closings.countAsWitness(
          moneyReader(request, reply),
          params.id,
          body,
          metaOf(request),
        );
      },
    );
    app.post(
      "/api/cash-closings/:id/answer",
      {
        onRequest: allow("shipments.carry"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: closingAnswerBody,
          response: closing,
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return closings.answer(
          moneyReader(request, reply),
          params.id,
          body.answer,
          metaOf(request),
        );
      },
    );
    app.post(
      "/api/cash-closings/:id/witness",
      {
        onRequest: allow("couriers.supervise"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: closingWitnessBody,
          response: closing,
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return closings.witness(
          moneyReader(request, reply),
          params.id,
          body.note,
          metaOf(request),
          body.review,
        );
      },
    );
  },
};
