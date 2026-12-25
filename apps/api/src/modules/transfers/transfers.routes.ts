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
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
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
        schema: { querystring: remitPlanQuery, response: { 200: remitPlanSchema } },
      },
      async (request) => remitPlan(db, actorOf(request), request.query.branchId),
    );
    app.get(
      "/api/remit-branches",
      {
        onRequest: allow(...SEES),
        schema: { response: { 200: z.array(remitBranchSchema) } },
      },
      async (request) => remitBranches(db, actorOf(request)),
    );
    app.get(
      "/api/cash-transfers",
      {
        onRequest: allow(...WITNESSES),
        schema: { querystring: transferListQuery, response: { 200: transferListSchema } },
      },
      async (request) => transfers.list(actorOf(request), request.query),
    );
    app.get(
      "/api/cash-transfers/:id",
      { onRequest: allow(...WITNESSES), schema: { params: idParam, response: transfer } },
      async (request) => transfers.get(actorOf(request), request.params.id),
    );
    app.post(
      "/api/cash-transfers",
      {
        onRequest: allow("cash.approve"),
        schema: { body: transferCreateBody, response: transfer },
      },
      async (request) => transfers.create(actorOf(request), request.body, metaOf(request)),
    );
    app.get(
      "/api/cash-handovers/receivers",
      { onRequest: allow("cash.receive"), schema: { response: { 200: z.array(personSchema) } } },
      async (request) => transfers.receivers(actorOf(request)),
    );
    app.post(
      "/api/cash-handovers",
      { onRequest: allow("cash.receive"), schema: { body: handoverBody, response: transfer } },
      async (request) => {
        const { receiverId, notes } = request.body;
        return transfers.handOver(actorOf(request), receiverId, notes);
      },
    );

    app.post(
      "/api/cash-transfers/:id/count",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: cashCountBody, response: transfer },
      },
      async (request) => transfers.count(actorOf(request), request.params.id, request.body.notes),
    );
    app.post(
      "/api/cash-transfers/:id/parcel",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: transferParcelBody, response: transfer },
      },
      async (request) => transfers.pack(actorOf(request), request.params.id, request.body),
    );
    app.post(
      "/api/cash-transfers/:id/witness",
      { onRequest: allow(...WITNESSES), schema: { params: idParam, response: transfer } },
      async (request) => transfers.witness(actorOf(request), request.params.id),
    );
    app.post(
      "/api/cash-transfers/:id/send",
      { onRequest: allow("cash.receive"), schema: { params: idParam, response: transfer } },
      async (request) => transfers.send(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/cash-transfers/:id/receive",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: cashCountBody, response: transfer },
      },
      async (request) => {
        const { params, body } = request;
        return transfers.receive(actorOf(request), params.id, body.notes, metaOf(request));
      },
    );
    app.post(
      "/api/cash-transfers/:id/accept",
      {
        onRequest: allow("couriers.witness", "cash.approve"),
        schema: { params: idParam, body: transferAcceptBody, response: transfer },
      },
      async (request) => {
        const { params, body } = request;
        return transfers.accept(actorOf(request), params.id, body.note, metaOf(request));
      },
    );
    app.post(
      "/api/cash-transfers/:id/cancel",
      {
        onRequest: allow("cash.receive", "cash.approve"),
        schema: { params: idParam, body: transferNoteBody, response: transfer },
      },
      async (request) => {
        const { params, body } = request;
        return transfers.cancel(actorOf(request), params.id, body.note, metaOf(request));
      },
    );
  },
};
