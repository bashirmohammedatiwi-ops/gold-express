/** المساعدة في تطبيق التاجر: مشكلة يبلّغ عنها، وطلباته، وتعويض ينتظر جوابه */
import {
  idParam,
  numberParam,
  OWN_PROBLEM_KINDS,
  ownCompensationAnswerBody,
  ownCompensationListQuery,
  ownCompensationListSchema,
  ownCompensationSchema,
  ownHelpSchema,
  ownProblemBody,
  ownProblemSentSchema,
  ownTicketListQuery,
  ownTicketListSchema,
  ownTicketRowSchema,
  ownTicketSchema,
  ownTicketStepBody,
} from "@dahab/shared";
import { z } from "zod";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { App, Module } from "../../http/module.ts";
import { CompensationsService } from "../compensations/compensations.service.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { ownHelpExports } from "./merchant-help.exports.ts";
import { OwnCompensationsReader } from "./own-compensations.reader.ts";
import { ticketAttention } from "./own-ticket-view.ts";
import { OwnTicketsService } from "./own-tickets.service.ts";

import { shipmentHelp } from "./shipment-help.ts";

const BASE = "/api/merchant-app";
/** ما يراه كل واحد منهم تختاره القاعدة: المال لمن له صلاحيته، والشحنة لمن يراها */
const asks = allowMember("tickets.open", "claims.open", "money.use");
const followsClaims = allowMember("claims.open", "money.use");

export const merchantHelpModule: Module = {
  name: "merchant-help",
  register(app, { db, events, memberExporter }) {
    const tickets = new OwnTicketsService(db);
    const reader = new OwnCompensationsReader(db);
    const compensations = new CompensationsService(db, new OperationsService(db, events));
    app.get(
      `${BASE}/shipments/:number/help`,
      {
        onRequest: asks,
        schema: {
          params: numberParam,
          response: {
            200: z.object({
              existing: z.array(
                z.object({ problem: z.enum(OWN_PROBLEM_KINDS), id: z.number().int().positive() }),
              ),
              problems: z.array(z.enum(OWN_PROBLEM_KINDS)),
              tickets: z.array(ownTicketRowSchema),
            }),
          },
        },
      },
      async (request) => {
        const member = memberOf(request);
        return db.asMember(member, (tx) => shipmentHelp(tx, member, request.params.number));
      },
    );
    app.get(
      `${BASE}/tickets/attention`,
      {
        onRequest: asks,
        schema: {
          response: {
            200: z.object({
              waiting: z.number().int().nonnegative(),
              solved: z.number().int().nonnegative(),
              items: z.array(ownTicketRowSchema),
            }),
          },
        },
      },
      async (request, reply) => {
        reply.header("Cache-Control", "no-store");
        const member = memberOf(request);
        return db.asMember(member, (tx) => ticketAttention(tx, member));
      },
    );
    ticketRoutes(app, tickets);
    compensationRoutes(app, reader, compensations);
    ownHelpExports(app, memberExporter, tickets, reader);
  },
};

function ticketRoutes(app: App, tickets: OwnTicketsService): void {
  app.get(
    `${BASE}/tickets`,
    {
      onRequest: asks,
      schema: { querystring: ownTicketListQuery, response: { 200: ownTicketListSchema } },
    },
    async (request) => tickets.list(memberOf(request), request.query),
  );
  app.post(
    `${BASE}/tickets`,
    {
      onRequest: asks,
      schema: {
        querystring: z.object({ statusChangedAt: z.iso.datetime({ offset: true }).optional() }),
        body: ownProblemBody,
        response: { 200: ownProblemSentSchema },
      },
    },
    async (request) =>
      tickets.report(
        memberOf(request),
        request.body,
        metaOf(request),
        request.query.statusChangedAt,
      ),
  );
  app.get(
    `${BASE}/tickets/:id`,
    { onRequest: asks, schema: { params: idParam, response: { 200: ownTicketSchema } } },
    async (request) => tickets.get(memberOf(request), request.params.id),
  );
  app.post(
    `${BASE}/tickets/:id/steps`,
    {
      onRequest: asks,
      schema: { params: idParam, body: ownTicketStepBody, response: { 200: ownTicketSchema } },
    },
    async (request) =>
      tickets.step(memberOf(request), request.params.id, request.body, metaOf(request)),
  );
}

function compensationRoutes(
  app: App,
  reader: OwnCompensationsReader,
  compensations: CompensationsService,
): void {
  app.get(
    `${BASE}/help`,
    { onRequest: asks, schema: { response: { 200: ownHelpSchema } } },
    async (request) => reader.help(memberOf(request)),
  );
  app.get(
    `${BASE}/compensations`,
    {
      onRequest: followsClaims,
      schema: {
        querystring: ownCompensationListQuery,
        response: { 200: ownCompensationListSchema },
      },
    },
    async (request) => reader.list(memberOf(request), request.query),
  );
  app.get(
    `${BASE}/compensations/:id`,
    {
      onRequest: followsClaims,
      schema: { params: idParam, response: { 200: ownCompensationSchema } },
    },
    async (request) => reader.get(memberOf(request), request.params.id),
  );
  app.post(
    `${BASE}/compensations/:id/answer`,
    {
      onRequest: allowMember("money.use"),
      schema: {
        params: idParam,
        body: ownCompensationAnswerBody,
        response: { 200: ownCompensationSchema },
      },
    },
    async (request) => {
      const member = memberOf(request);
      const { id } = request.params;
      await compensations.answer(member, id, request.body, metaOf(request));
      return reader.get(member, id);
    },
  );
}
