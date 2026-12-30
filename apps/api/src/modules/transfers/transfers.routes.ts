/** نقل النقد بين صناديق الفروع والإدارة */
import {
  cashCountBody,
  handoverBody,
  idParam,
  type Permission,
  personSchema,
  remitBranchSchema,
  remitPlanQuery,
  remitPlanSchema,
  transferAcceptBody,
  transferCreateBody,
  transferDetailSchema,
  transferListQuery,
  transferListSchema,
  transferNoteBody,
  transferParcelBody,
} from "@dahab/shared";
import { z } from "zod";
import { allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
import { remitBranches } from "./remit-branches.ts";
import { remitPlan } from "./remit-sums.ts";
import { remitBranchesExport, transferExports } from "./transfers.exports.ts";
import { TransfersService } from "./transfers.service.ts";

const SEES: [Permission, ...Permission[]] = ["cash.receive", "cash.approve", "money.read"];
/** الشاهد يفتح ما طُلب منه أن يشهد عليه */
const WITNESSES: [Permission, ...Permission[]] = [...SEES, "couriers.witness"];

export const transfersModule: Module = {
  name: "transfers",
  register(app, { db, exporter }) {
    const transfers = new TransfersService(db);
    transferExports(app, exporter, transfers, SEES);
    remitBranchesExport(app, exporter, db, SEES);
    const transfer = { 200: transferDetailSchema };

    app.get(
      "/api/remit-plan",
      {
        onRequest: allow(...SEES),
        schema: {
          headers: moneyHeaders,
          querystring: remitPlanQuery,
          response: { 200: remitPlanSchema },
        },
      },
      async (request, reply) => remitPlan(db, moneyReader(request, reply), request.query.branchId),
    );
    app.get(
      "/api/remit-branches",
      {
        onRequest: allow(...SEES),
        schema: {
          headers: moneyHeaders,
          response: { 200: z.array(remitBranchSchema) },
        },
      },
      async (request, reply) => remitBranches(db, moneyReader(request, reply)),
    );
    app.get(
      "/api/cash-transfers",
      {
        onRequest: allow(...WITNESSES),
        schema: {
          headers: moneyHeaders,
          querystring: transferListQuery,
          response: { 200: transferListSchema },
        },
      },
      async (request, reply) => transfers.list(moneyReader(request, reply), request.query),
    );
    app.get(
      "/api/cash-transfers/:id",
      {
        onRequest: allow(...WITNESSES),
        schema: { headers: moneyHeaders, params: idParam, response: transfer },
      },
      async (request, reply) => transfers.get(moneyReader(request, reply), request.params.id),
    );
    app.post(
      "/api/cash-transfers",
      {
        onRequest: allow("cash.approve"),
        schema: { headers: moneyHeaders, body: transferCreateBody, response: transfer },
      },
      async (request, reply) =>
        transfers.create(moneyReader(request, reply), request.body, metaOf(request)),
    );
    app.get(
      "/api/cash-handovers/receivers",
      {
        onRequest: allow("cash.receive"),
        schema: { headers: moneyHeaders, response: { 200: z.array(personSchema) } },
      },
      async (request, reply) => transfers.receivers(moneyReader(request, reply)),
    );
    app.post(
      "/api/cash-handovers",
      {
        onRequest: allow("cash.receive"),
        schema: { headers: moneyHeaders, body: handoverBody, response: transfer },
      },
      async (request, reply) => {
        const { receiverId, notes } = request.body;
        return transfers.handOver(moneyReader(request, reply), receiverId, notes);
      },
    );

    app.post(
      "/api/cash-transfers/:id/count",
      {
        onRequest: allow("cash.receive"),
        schema: { headers: moneyHeaders, params: idParam, body: cashCountBody, response: transfer },
      },
      async (request, reply) =>
        transfers.count(moneyReader(request, reply), request.params.id, request.body.notes),
    );
    app.post(
      "/api/cash-transfers/:id/parcel",
      {
        onRequest: allow("cash.receive"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: transferParcelBody,
          response: transfer,
        },
      },
      async (request, reply) =>
        transfers.pack(moneyReader(request, reply), request.params.id, request.body),
    );
    app.post(
      "/api/cash-transfers/:id/witness",
      {
        onRequest: allow(...WITNESSES),
        schema: { headers: moneyHeaders, params: idParam, response: transfer },
      },
      async (request, reply) => transfers.witness(moneyReader(request, reply), request.params.id),
    );
    app.post(
      "/api/cash-transfers/:id/send",
      {
        onRequest: allow("cash.receive"),
        schema: { headers: moneyHeaders, params: idParam, response: transfer },
      },
      async (request, reply) =>
        transfers.send(moneyReader(request, reply), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/cash-transfers/:id/receive",
      {
        onRequest: allow("cash.receive"),
        schema: { headers: moneyHeaders, params: idParam, body: cashCountBody, response: transfer },
      },
      async (request, reply) => {
        const { params, body } = request;
        return transfers.receive(
          moneyReader(request, reply),
          params.id,
          body.notes,
          metaOf(request),
        );
      },
    );
    app.post(
      "/api/cash-transfers/:id/accept",
      {
        onRequest: allow("couriers.witness", "cash.approve"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: transferAcceptBody,
          response: transfer,
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return transfers.accept(moneyReader(request, reply), params.id, body.note, metaOf(request));
      },
    );
    app.post(
      "/api/cash-transfers/:id/cancel",
      {
        onRequest: allow("cash.receive", "cash.approve"),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: transferNoteBody,
          response: transfer,
        },
      },
      async (request, reply) => {
        const { params, body } = request;
        return transfers.cancel(moneyReader(request, reply), params.id, body.note, metaOf(request));
      },
    );
  },
};
