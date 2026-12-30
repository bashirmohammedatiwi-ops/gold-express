/** القضايا. الفقدان يُفتح من عملية report_missing على الشحنة، وفرق النقد من إقفال المندوب */
import {
  caseCountsSchema,
  caseDecisionBody,
  caseDetailSchema,
  caseListQuery,
  caseListSchema,
  casePeopleQuery,
  casePersonSchema,
  caseReportBody,
  caseStepBody,
  idParam,
  lateCashBody,
} from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { colleaguesQuery } from "../../lib/colleagues.ts";
import { AppError } from "../../lib/errors.ts";
import { CompensationsService } from "../compensations/compensations.service.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { CaseClock } from "./case-clock.ts";
import { CaseStepsService } from "./case-steps.service.ts";
import { CaseViewService } from "./case-view.service.ts";
import { caseExports } from "./cases.exports.ts";
import { CashDecisionsService } from "./cash-decisions.ts";
import { receiveLateCash } from "./late-cash.ts";
import { followCases } from "./shipment-cases.ts";

const readHeaders = z.looseObject({ "x-expected-user-id": z.uuid().optional() });
function reader(request: FastifyRequest) {
  const actor = actorOf(request);
  const expected = request.headers["x-expected-user-id"];
  if (expected !== undefined && expected !== actor.id)
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح القضايا من جديد.");
  return actor;
}
const MINUTE = 60_000;

export const casesModule: Module = {
  name: "cases",
  register(app, { db, events, exporter, background }) {
    const cases = new CaseViewService(db);
    const steps = new CaseStepsService(db);
    const operations = new OperationsService(db, events);
    const decisions = new CashDecisionsService(db, operations);
    const clock = new CaseClock(db, operations, new CompensationsService(db, operations));
    events.onShipment(followCases);
    caseExports(app, exporter, cases);
    background.add({ name: "case_deadlines", everyMs: MINUTE, run: () => clock.tick() });
    background.add({ name: "case_days", everyMs: 60 * MINUTE, run: () => clock.hourly() });

    app.get(
      "/api/cases",
      {
        onRequest: allow("shipments.read"),
        schema: {
          headers: readHeaders,
          querystring: caseListQuery,
          response: { 200: caseListSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return cases.list(reader(request), request.query);
      },
    );
    app.post(
      "/api/cases",
      {
        onRequest: allow("cases.work"),
        schema: {
          body: caseReportBody,
          response: { 201: created.extend({ restricted: z.boolean().optional() }) },
        },
      },
      async (request, reply) => {
        const receipt = await steps.reportReceipt(actorOf(request), request.body, metaOf(request));
        return reply.header("Cache-Control", "no-store").status(201).send(receipt);
      },
    );
    app.get(
      "/api/case-counts",
      {
        onRequest: allow("shipments.read"),
        schema: {
          headers: readHeaders,
          querystring: caseListQuery.pick({ branchId: true, kind: true, view: true }),
          response: { 200: caseCountsSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return cases.counts(reader(request), request.query);
      },
    );
    app.get(
      "/api/case-people",
      {
        onRequest: allow("cases.work", "tickets.work"),
        schema: {
          headers: readHeaders,
          querystring: casePeopleQuery,
          response: { 200: z.array(casePersonSchema) },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const { q, purpose, offset } = request.query;
        return steps.people(reader(request), q, purpose, offset);
      },
    );
    app.get(
      "/api/cases/:id",
      {
        onRequest: allow("shipments.read"),
        schema: {
          params: idParam,
          headers: readHeaders,
          response: { 200: caseDetailSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return cases.get(reader(request), request.params.id);
      },
    );
    app.get(
      "/api/cases/:id/colleagues",
      {
        onRequest: allow("cases.work"),
        schema: {
          params: idParam,
          headers: readHeaders,
          querystring: colleaguesQuery,
          response: { 200: z.array(casePersonSchema) },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        return steps.colleagues(
          reader(request),
          request.params.id,
          request.query.q,
          request.query.selectedId,
        );
      },
    );
    app.post(
      "/api/cases/:id/steps",
      {
        onRequest: allow("cases.work"),
        schema: { params: idParam, body: caseStepBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await steps.step(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/cases/:id/decision",
      {
        onRequest: allow("differences.decide", "cash.receive"),
        schema: { params: idParam, body: caseDecisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await decisions.decide(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/cases/:id/late-cash",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: lateCashBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await receiveLateCash(db, actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
  },
};
