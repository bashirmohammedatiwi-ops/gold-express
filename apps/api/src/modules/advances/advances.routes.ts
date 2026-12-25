/** سلف التجار. مغلقة حتى تحدد الإدارة العامة حد الشركة، ثم تُفتح لكل تاجر وحده */
import {
  advanceDetailSchema,
  advanceListQuery,
  advanceListSchema,
  advanceRequestBody,
  advanceStepBody,
  advanceTermsBody,
  companyLimitBody,
  companyLimitSchema,
  idParam,
  merchantAdvanceSchema,
  type Permission,
} from "@dahab/shared";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { advanceClock, checkAdvances } from "./advance-clock.ts";
import { advanceExports } from "./advances.exports.ts";
import { AdvancesService } from "./advances.service.ts";

const MINUTE = 60_000;
const SEES: [Permission, ...Permission[]] = [
  "advances.request",
  "advances.decide",
  "payouts.prepare",
  "money.read",
];

export const advancesModule: Module = {
  name: "advances",
  register(app, { db, exporter, background }) {
    const service = new AdvancesService(db);
    advanceExports(app, exporter, service, SEES);
    background.add({ name: "advances", everyMs: MINUTE, run: () => advanceClock(db) });
    background.add({ name: "advance_days", everyMs: 60 * MINUTE, run: () => checkAdvances(db) });
    const one = { 200: advanceDetailSchema };

    app.get(
      "/api/advances",
      {
        onRequest: allow(...SEES),
        schema: { querystring: advanceListQuery, response: { 200: advanceListSchema } },
      },
      async (request) => service.list(actorOf(request), request.query),
    );
    app.get(
      "/api/advances/:id",
      { onRequest: allow(...SEES), schema: { params: idParam, response: one } },
      async (request) => service.get(actorOf(request), request.params.id),
    );
    // حالة السلفة ومن طلبها يحددان الخطوة، والخدمة تفحصهما
    app.post(
      "/api/advances/:id/steps",
      {
        onRequest: allow(...SEES),
        schema: { params: idParam, body: advanceStepBody, response: one },
      },
      async (request) =>
        service.step(actorOf(request), request.params.id, request.body, metaOf(request)),
    );

    app.get(
      "/api/merchants/:id/advance",
      {
        onRequest: allow(...SEES),
        schema: { params: idParam, response: { 200: merchantAdvanceSchema } },
      },
      async (request) => service.ofMerchant(actorOf(request), request.params.id),
    );
    app.post(
      "/api/merchants/:id/advance",
      {
        onRequest: allow("advances.request"),
        schema: { params: idParam, body: advanceRequestBody, response: one },
      },
      async (request) =>
        service.request(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
    app.put(
      "/api/merchants/:id/advance",
      {
        onRequest: allow("advances.decide"),
        schema: {
          params: idParam,
          body: advanceTermsBody,
          response: { 200: merchantAdvanceSchema },
        },
      },
      async (request) =>
        service.setTerms(actorOf(request), request.params.id, request.body, metaOf(request)),
    );

    app.get(
      "/api/advance-limit",
      { onRequest: allow("advances.decide"), schema: { response: { 200: companyLimitSchema } } },
      async (request) => service.limit(actorOf(request)),
    );
    app.put(
      "/api/advance-limit",
      {
        onRequest: allow("advances.decide"),
        schema: { body: companyLimitBody, response: { 200: companyLimitSchema } },
      },
      async (request) => service.setLimit(actorOf(request), request.body.limit, metaOf(request)),
    );
  },
};
