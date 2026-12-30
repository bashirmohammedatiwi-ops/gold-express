/** بعد نقل الفرع: كشف التاجر وجوابه، وقرار الإدارة، وما يُصحح أو يُضاف بموافقة اثنين */
import {
  caseOpeningSchema,
  idParam,
  OPENING_STAFF,
  oldCashParam,
  oldCashSchema,
  openingAnswerBody,
  openingConfirmBody,
  openingConsentBody,
  openingDecisionBody,
  openingMoveBody,
  openingMoveListSchema,
  openingMoveSchema,
  openingMovesQuery,
  openingPaperQuery,
  openingRefuseBody,
  openingStatementListSchema,
  openingStatementSchema,
  openingStatementsQuery,
  ownOpeningPageSchema,
  PHOTO_LIMITS,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { moneyHeaders, moneyReader } from "../money/money-reader.ts";
import { sendPapers } from "../openings/papers/send-papers.ts";
import { CaseOpenings } from "./case-opening.service.ts";
import { OpeningDecisions } from "./decisions.service.ts";
import { OpeningMoves } from "./moves.service.ts";
import { OldCashService } from "./old-cash.service.ts";
import { openingBalanceExports } from "./opening-balances.exports.ts";
import { OwnOpeningService } from "./own-opening.service.ts";
import type { SentPaper } from "./signed-papers.ts";
import { statementPaper } from "./statement-paper.ts";
import { OpeningStatements } from "./statements.service.ts";

const BASE = "/api/merchant-app/opening";

export const openingBalancesModule: Module = {
  name: "opening-balances",
  register(app, { db, exporter, photos }) {
    const statements = new OpeningStatements(db, photos);
    const moves = new OpeningMoves(db, photos);
    ownRoutes(app, new OwnOpeningService(db));
    statementRoutes(app, db, statements);
    moveRoutes(app, moves);
    openingBalanceExports(app, exporter, { statements, moves }, OPENING_STAFF);

    oldCashRoutes(app, new OldCashService(db));

    const files = new CaseOpenings(db);
    app.get(
      "/api/cases/:id/opening",
      {
        onRequest: allow("shipments.read"),
        schema: { params: idParam, response: { 200: caseOpeningSchema } },
      },
      async (request) => files.get(actorOf(request), request.params.id),
    );
    const decisions = new OpeningDecisions(db);
    app.post(
      "/api/cases/:id/opening-decision",
      {
        onRequest: allow("cases.decide"),
        schema: {
          ...{ params: idParam, body: openingDecisionBody },
          response: { 200: z.object({ ok: z.literal(true) }) },
        },
      },
      async (request) => {
        const { params, body } = request;
        await decisions.decide(actorOf(request), params.id, body, metaOf(request));
        return { ok: true as const };
      },
    );
  },
};

/** لصاحب الحساب وحده: موافقته دَين له أو عليه */
function ownRoutes(app: App, own: OwnOpeningService): void {
  const onRequest = allowMember("account.own");
  const response = { 200: ownOpeningPageSchema };
  app.get(BASE, { onRequest, schema: { response } }, async (request) => own.get(memberOf(request)));
  app.post(
    `${BASE}/answer`,
    { onRequest, schema: { body: openingAnswerBody, response } },
    async (request) => own.answer(memberOf(request), request.body, metaOf(request)),
  );
  app.post(
    `${BASE}/requests/:id`,
    { onRequest, schema: { params: idParam, body: openingConsentBody, response } },
    async (request) => {
      const { params, body } = request;
      return own.consent(memberOf(request), params.id, body.agree, metaOf(request));
    },
  );
}

function sentPaper(number: string, photo: unknown): SentPaper {
  if (!Buffer.isBuffer(photo)) throw invalidField("photo", "أرفق صورة الورقة وعليها توقيعه");
  return { number, photo };
}

function statementRoutes(app: App, db: Db, statements: OpeningStatements): void {
  app.get(
    "/api/opening-statements/:id/paper",
    { onRequest: allow(...OPENING_STAFF), schema: { params: idParam } },
    async (request, reply) => {
      const paper = await statementPaper(db, actorOf(request), request.params.id);
      return sendPapers(reply, [paper], `كشف ${paper.merchantName}`);
    },
  );
  app.get(
    "/api/opening-statements",
    {
      onRequest: allow(...OPENING_STAFF),
      schema: {
        querystring: openingStatementsQuery,
        response: { 200: openingStatementListSchema },
      },
    },
    async (request) => statements.list(actorOf(request), request.query),
  );
  app.post(
    "/api/opening-statements/:id/confirm",
    {
      onRequest: allow("openings.check"),
      schema: {
        ...{ params: idParam, body: openingConfirmBody },
        response: { 200: openingStatementSchema },
      },
    },
    async (request) => {
      const { params, body } = request;
      return statements.confirm(actorOf(request), params.id, body.note, metaOf(request));
    },
  );
  app.post(
    "/api/opening-statements/:id/paper",
    {
      onRequest: allow("openings.prepare", "openings.sign"),
      bodyLimit: PHOTO_LIMITS.paperBytes,
      schema: {
        ...{ params: idParam, querystring: openingPaperQuery },
        response: { 200: openingStatementSchema },
      },
    },
    async (request) => {
      const { params, query, body } = request;
      const paper = sentPaper(query.paper, body);
      return statements.sign(actorOf(request), params.id, paper, metaOf(request));
    },
  );
}

function moveRoutes(app: App, moves: OpeningMoves): void {
  const response = { 200: openingMoveSchema };
  app.get(
    "/api/opening-moves",
    {
      onRequest: allow(...OPENING_STAFF),
      schema: { querystring: openingMovesQuery, response: { 200: openingMoveListSchema } },
    },
    async (request) => moves.list(actorOf(request), request.query),
  );
  app.post(
    "/api/opening-moves",
    { onRequest: allow("openings.prepare"), schema: { body: openingMoveBody, response } },
    async (request) => moves.prepare(actorOf(request), request.body, metaOf(request)),
  );
  app.post(
    "/api/opening-moves/:id/approve",
    {
      onRequest: allow("openings.sign", "openings.approve"),
      schema: { params: idParam, response },
    },
    async (request) => moves.approve(actorOf(request), request.params.id, metaOf(request)),
  );
  app.post(
    "/api/opening-moves/:id/paper",
    {
      onRequest: allow("openings.prepare", "openings.sign"),
      bodyLimit: PHOTO_LIMITS.paperBytes,
      schema: { params: idParam, querystring: openingPaperQuery, response },
    },
    async (request) => {
      const { params, query, body } = request;
      const paper = sentPaper(query.paper, body);
      return moves.sign(actorOf(request), params.id, paper, metaOf(request));
    },
  );
  app.post(
    "/api/opening-moves/:id/refuse",
    {
      onRequest: allow(...OPENING_STAFF),
      schema: { params: idParam, body: openingRefuseBody, response },
    },
    async (request) => {
      const { params, body } = request;
      return moves.refuse(actorOf(request), params.id, body.reason, metaOf(request));
    },
  );
}

function oldCashRoutes(app: App, drawers: OldCashService): void {
  const onRequest = allow("cash.receive", "cash.approve");
  app.get(
    "/api/old-cash",
    { onRequest, schema: { headers: moneyHeaders, response: { 200: z.array(oldCashSchema) } } },
    async (request, reply) => drawers.list(moneyReader(request, reply)),
  );
  app.post(
    "/api/old-cash/:ownerId/merge",
    { onRequest, schema: { headers: moneyHeaders, params: oldCashParam, response: { 200: ok } } },
    async (request, reply) => {
      await drawers.merge(moneyReader(request, reply), request.params.ownerId, metaOf(request));
      return done;
    },
  );
}
