/** الدعم: المكالمات اليوم، وتذاكر التطبيق والبوابة وصفحة الزبون عندما تُبنى */
import {
  casePersonSchema,
  idParam,
  nextTicketSchema,
  ticketBody,
  ticketCountsSchema,
  ticketDetailSchema,
  ticketExpectations,
  ticketListQuery,
  ticketListSchema,
  ticketOpenedSchema,
  ticketPhoneSchema,
  ticketStepBody,
  urgentWordsSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { AppError } from "../../lib/errors.ts";
import { ticketClock } from "./ticket-clock.ts";
import { ticketReader, ticketReadHeaders } from "./ticket-read.ts";
import { TicketStepsService } from "./ticket-steps.service.ts";
import { TicketViewService } from "./ticket-view.service.ts";
import { ticketExports } from "./tickets.exports.ts";
import { UrgentWordsService } from "./urgent-words.service.ts";

const MINUTE = 60_000;
/** المدقق يقرأ ولا يعمل عليها */
const READERS = ["tickets.work", "audit.read"] as const;

export const ticketsModule: Module = {
  name: "tickets",
  register(app, { db, exporter, background }) {
    const tickets = new TicketViewService(db);
    const steps = new TicketStepsService(db);
    const words = new UrgentWordsService(db);
    ticketExports(app, exporter, tickets);
    background.add({ name: "ticket_deadlines", everyMs: MINUTE, run: () => ticketClock(db) });

    app.get(
      "/api/tickets",
      {
        onRequest: allow(...READERS),
        schema: { querystring: ticketListQuery, response: { 200: ticketListSchema } },
      },
      async (request) => tickets.list(actorOf(request), request.query),
    );
    app.post(
      "/api/tickets",
      {
        // من يرد على الهاتف في الفرع قد لا يعمل في الدعم
        onRequest: allow("tickets.work", "cases.work"),
        schema: { body: ticketBody, response: { 201: ticketOpenedSchema } },
      },
      async (request, reply) =>
        reply.status(201).send(await steps.open(actorOf(request), request.body, metaOf(request))),
    );
    app.get(
      "/api/ticket-counts",
      {
        onRequest: allow(...READERS),
        schema: {
          querystring: ticketListQuery.pick({ branchId: true }),
          response: { 200: ticketCountsSchema },
        },
      },
      async (request) => tickets.counts(actorOf(request), request.query.branchId),
    );
    app.get(
      "/api/tickets/next",
      {
        onRequest: allow(...READERS),
        schema: { headers: ticketReadHeaders, response: { 200: nextTicketSchema } },
      },
      async (request, reply) => tickets.next(ticketReader(request, reply)),
    );
    app.get(
      "/api/tickets/:id",
      {
        onRequest: allow(...READERS),
        schema: {
          headers: ticketReadHeaders,
          params: idParam,
          response: { 200: ticketDetailSchema },
        },
      },
      async (request, reply) => tickets.get(ticketReader(request, reply), request.params.id),
    );
    app.get(
      "/api/tickets/:id/colleagues",
      {
        onRequest: allow("tickets.work"),
        schema: {
          headers: ticketReadHeaders,
          params: idParam,
          querystring: z.object({
            q: z.string().trim().max(100).optional(),
            selectedId: z.uuid().optional(),
          }),
          response: { 200: z.array(casePersonSchema) },
        },
      },
      async (request, reply) =>
        steps.colleagues(
          ticketReader(request, reply),
          request.params.id,
          request.query.q,
          request.query.selectedId,
        ),
    );
    app.post(
      "/api/tickets/:id/phone",
      {
        onRequest: allow("tickets.work"),
        schema: {
          params: idParam,
          body: ticketExpectations.nullish(),
          response: { 200: ticketPhoneSchema },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const actor = actorOf(request);
        const { expectedUserId, expectedIsMine } = request.body ?? {};
        if (expectedUserId !== undefined && expectedUserId !== actor.id)
          throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح التذكرة من جديد.");
        return steps.phone(actor, request.params.id, metaOf(request), expectedIsMine);
      },
    );
    app.post(
      "/api/tickets/:id/steps",
      {
        onRequest: allow("tickets.work"),
        schema: { params: idParam, body: ticketStepBody, response: { 200: ok } },
      },
      async (request) => {
        await steps.step(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
    app.get(
      "/api/urgent-words",
      {
        onRequest: allow("work_rules.write"),
        schema: { response: { 200: urgentWordsSchema } },
      },
      async (request) => ({ words: await words.list(actorOf(request)) }),
    );
    app.put(
      "/api/urgent-words",
      {
        onRequest: allow("work_rules.write"),
        schema: { body: urgentWordsSchema, response: { 200: ok } },
      },
      async (request) => {
        await words.replace(actorOf(request), request.body.words, metaOf(request));
        return done;
      },
    );
  },
};
