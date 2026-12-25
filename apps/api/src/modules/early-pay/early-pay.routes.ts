/** الدفع للتاجر عند التسليم */
import {
  earlyPayApproveBody,
  earlyPayLimitBody,
  earlyPayLimitSchema,
  earlyPayListQuery,
  earlyPayListSchema,
  earlyPayNoteBody,
  earlyPayRequestBody,
  earlyPaySchema,
  idParam,
  merchantEarlyPaySchema,
  type Permission,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { earlyPayExports } from "./early-pay.exports.ts";
import { EarlyPayService } from "./early-pay.service.ts";

const DECIDES: [Permission, ...Permission[]] = ["early_pay.request", "early_pay.decide"];
const SEES: [Permission, ...Permission[]] = [...DECIDES, "payouts.prepare", "money.read"];

export const earlyPayModule: Module = {
  name: "early-pay",
  register(app, { db, exporter }) {
    const service = new EarlyPayService(db);
    earlyPayExports(app, exporter, service, SEES);
    const one = { 200: earlyPaySchema };

    app.get(
      "/api/early-pays",
      {
        onRequest: allow(...SEES),
        schema: { querystring: earlyPayListQuery, response: { 200: earlyPayListSchema } },
      },
      async (request) => service.list(actorOf(request), request.query),
    );
    app.get(
      "/api/merchants/:id/early-pay",
      {
        onRequest: allow(...SEES),
        schema: { params: idParam, response: { 200: merchantEarlyPaySchema } },
      },
      async (request) => service.ofMerchant(actorOf(request), request.params.id),
    );
    app.post(
      "/api/merchants/:id/early-pay",
      {
        onRequest: allow("early_pay.request"),
        schema: { params: idParam, body: earlyPayRequestBody, response: one },
      },
      async (request) =>
        service.request(actorOf(request), request.params.id, request.body, metaOf(request)),
    );

    // حالة الطلب ومن أعدّه يحددان الخطوة، والخدمة تفحصهما
    app.post(
      "/api/early-pays/:id/approve",
      {
        onRequest: allow("early_pay.decide"),
        schema: { params: idParam, body: earlyPayApproveBody, response: one },
      },
      async (request) =>
        service.approve(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
    for (const action of ["reject", "resume", "end"] as const) {
      app.post(
        `/api/early-pays/:id/${action}`,
        {
          onRequest: allow(...DECIDES),
          schema: { params: idParam, body: earlyPayNoteBody, response: one },
        },
        async (request) =>
          service[action](actorOf(request), request.params.id, request.body.note, metaOf(request)),
      );
    }

    app.get(
      "/api/early-pay-limit",
      { onRequest: allow("early_pay.decide"), schema: { response: { 200: earlyPayLimitSchema } } },
      async (request) => service.limit(actorOf(request)),
    );
    app.put(
      "/api/early-pay-limit",
      {
        onRequest: allow("early_pay.decide"),
        schema: { body: earlyPayLimitBody, response: { 200: earlyPayLimitSchema } },
      },
      async (request) => service.setLimit(actorOf(request), request.body.limit, metaOf(request)),
    );
  },
};
