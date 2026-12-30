/** حساب التاجر ودفعاته */
import {
  dueListQuery,
  dueListSchema,
  idParam,
  merchantBalanceSchema,
  type Permission,
  payableQuery,
  payableSchema,
  payoutCountsQuery,
  payoutCountsSchema,
  payoutCreateBody,
  payoutDetailSchema,
  payoutHandBody,
  payoutListQuery,
  payoutListSchema,
  payoutNoteBody,
  payoutRejectBody,
  payoutSendBody,
} from "@dahab/shared";
import { z } from "zod";
import { allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
import { BalancesService } from "./balances.ts";
import { payoutExports } from "./payouts.exports.ts";
import { PayoutsService } from "./payouts.service.ts";

const APPROVERS: [Permission, ...Permission[]] = ["payouts.approve", "payouts.approve_large"];
/** من يسجل طلب التاجر يتابعه أيضاً */
const SEES_PAYOUTS: [Permission, ...Permission[]] = [
  ...APPROVERS,
  "payouts.prepare",
  "merchants.write",
  "money.read",
];

export const payoutsModule: Module = {
  name: "payouts",
  register(app, { db, exporter }) {
    const payouts = new PayoutsService(db);
    const balances = new BalancesService(db);
    payoutExports(app, exporter, payouts, balances, SEES_PAYOUTS);
    const payout = { 200: payoutDetailSchema };

    app.get(
      "/api/merchants/:id/balance",
      {
        onRequest: allow(...SEES_PAYOUTS),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          response: { 200: merchantBalanceSchema },
        },
      },
      async (request, reply) => balances.get(moneyReader(request, reply), request.params.id),
    );
    app.get(
      "/api/merchants/:id/dues",
      {
        onRequest: allow(...SEES_PAYOUTS),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          querystring: dueListQuery,
          response: { 200: dueListSchema },
        },
      },
      async (request, reply) =>
        balances.dues(moneyReader(request, reply), request.params.id, request.query),
    );
    app.get(
      "/api/payable-merchants",
      {
        onRequest: allow("payouts.prepare", "money.read"),
        schema: {
          headers: moneyHeaders,
          querystring: payableQuery,
          response: { 200: z.array(payableSchema) },
        },
      },
      async (request, reply) => balances.payable(moneyReader(request, reply), request.query),
    );

    app.get(
      "/api/payouts",
      {
        onRequest: allow(...SEES_PAYOUTS),
        schema: {
          headers: moneyHeaders,
          querystring: payoutListQuery,
          response: { 200: payoutListSchema },
        },
      },
      async (request, reply) => payouts.list(moneyReader(request, reply), request.query),
    );
    app.get(
      "/api/payout-counts",
      {
        onRequest: allow(...SEES_PAYOUTS),
        schema: {
          headers: moneyHeaders,
          querystring: payoutCountsQuery,
          response: { 200: payoutCountsSchema },
        },
      },
      async (request, reply) => payouts.counts(moneyReader(request, reply), request.query.branchId),
    );
    app.get(
      "/api/payouts/:id",
      {
        onRequest: allow(...SEES_PAYOUTS),
        schema: { headers: moneyHeaders, params: idParam, response: payout },
      },
      async (request, reply) => payouts.get(moneyReader(request, reply), request.params.id),
    );
    app.post(
      "/api/payouts",
      {
        onRequest: allow("payouts.prepare", "merchants.write"),
        schema: { headers: moneyHeaders, body: payoutCreateBody, response: payout },
      },
      async (request, reply) =>
        payouts.create(moneyReader(request, reply), request.body, metaOf(request)),
    );

    // حالة الدفعة ومن أعدّها يحددان الخطوة، والخدمة تفحصهما
    app.post(
      "/api/payouts/:id/review",
      {
        onRequest: allow("payouts.prepare"),
        schema: { headers: moneyHeaders, params: idParam, response: payout },
      },
      async (request, reply) =>
        payouts.review(moneyReader(request, reply), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/payouts/:id/approve",
      {
        onRequest: allow(...APPROVERS),
        schema: { headers: moneyHeaders, params: idParam, response: payout },
      },
      async (request, reply) =>
        payouts.approve(moneyReader(request, reply), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/payouts/:id/reject",
      {
        onRequest: allow("payouts.prepare", ...APPROVERS),
        schema: {
          headers: moneyHeaders,
          params: idParam,
          body: payoutRejectBody,
          response: payout,
        },
      },
      async (request, reply) =>
        payouts.reject(
          moneyReader(request, reply),
          request.params.id,
          request.body,
          metaOf(request),
        ),
    );
    app.post(
      "/api/payouts/:id/cancel",
      {
        onRequest: allow("payouts.prepare", "merchants.write", ...APPROVERS),
        schema: { headers: moneyHeaders, params: idParam, body: payoutNoteBody, response: payout },
      },
      async (request, reply) =>
        payouts.cancel(
          moneyReader(request, reply),
          request.params.id,
          request.body.note,
          metaOf(request),
        ),
    );
    app.post(
      "/api/payouts/:id/hand-over",
      {
        onRequest: allow("payouts.prepare"),
        schema: { headers: moneyHeaders, params: idParam, body: payoutHandBody, response: payout },
      },
      async (request, reply) => {
        const { params, body } = request;
        return payouts.handOver(
          moneyReader(request, reply),
          params.id,
          body.receiverName,
          metaOf(request),
        );
      },
    );
    app.post(
      "/api/payouts/:id/send",
      {
        onRequest: allow("payouts.prepare"),
        schema: { headers: moneyHeaders, params: idParam, body: payoutSendBody, response: payout },
      },
      async (request, reply) =>
        payouts.send(
          moneyReader(request, reply),
          request.params.id,
          request.body.carrierId,
          metaOf(request),
        ),
    );
    app.post(
      "/api/payouts/:id/confirm",
      {
        onRequest: allow("payouts.prepare", ...APPROVERS),
        schema: { headers: moneyHeaders, params: idParam, body: payoutHandBody, response: payout },
      },
      async (request, reply) => {
        const { params, body } = request;
        return payouts.confirm(
          moneyReader(request, reply),
          params.id,
          body.receiverName,
          metaOf(request),
        );
      },
    );
    app.post(
      "/api/payouts/:id/bring-back",
      {
        onRequest: allow("payouts.prepare"),
        schema: { headers: moneyHeaders, params: idParam, body: payoutNoteBody, response: payout },
      },
      async (request, reply) =>
        payouts.bringBack(
          moneyReader(request, reply),
          request.params.id,
          request.body.note,
          metaOf(request),
        ),
    );
  },
};
