/** مطابقة الشركات لموظفي الإدارة. المال يتحرك من «سوِّ الحساب» وحده */
import {
  idParam,
  reconcileFileQuery,
  reconcileHoldBody,
  reconcileReceivedSchema,
  reconcileRowSchema,
  reconcileRowsQuery,
  reconcileRowsSchema,
  reconcileStepBody,
  reconcileSystemBody,
  reconciliationFileSchema,
  reconciliationsQuery,
  reconciliationsSchema,
  STATEMENT_LIMITS,
} from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import { actorOf, allow, metaOf } from "../../../http/guards.ts";
import { type App, created } from "../../../http/module.ts";
import { invalidField } from "../../../lib/errors.ts";
import { RECONCILES, SEES_ACCOUNT } from "../carrier-rights.ts";
import type { Reconciliations } from "./reconciliation.service.ts";

/** قراءة ملف كبير عمل ثقيل، ومن يخطئ في الفترة يعيده مرات */
export const FILES_OFTEN = { rateLimit: { max: 30, timeWindow: "1 minute" } };

export function fileIn({ body }: FastifyRequest): Buffer {
  if (!Buffer.isBuffer(body)) throw invalidField("file", "أرسل ملفاً");
  return body;
}

export function reconciliationRoutes(app: App, service: Reconciliations): void {
  const sees = allow(...SEES_ACCOUNT);
  const onRequest = allow(...RECONCILES);
  const file = { params: idParam, response: { 200: reconciliationFileSchema } };
  app.get(
    "/api/carriers/:id/reconciliations",
    {
      onRequest: sees,
      schema: {
        ...{ params: idParam, querystring: reconciliationsQuery },
        response: { 200: reconciliationsSchema },
      },
    },
    async (request) => service.list(actorOf(request), request.params.id, request.query.cursor),
  );
  app.post(
    "/api/carriers/:id/reconciliations",
    {
      ...{ onRequest, bodyLimit: STATEMENT_LIMITS.bytes, config: FILES_OFTEN },
      schema: {
        ...{ params: idParam, querystring: reconcileFileQuery },
        response: { 200: reconcileReceivedSchema },
      },
    },
    async (request) =>
      service.receiveFile(
        actorOf(request),
        request.params.id,
        { file: fileIn(request), query: request.query },
        metaOf(request),
      ),
  );
  app.post(
    "/api/carriers/:id/reconciliations/system",
    {
      ...{ onRequest, config: FILES_OFTEN },
      schema: { params: idParam, body: reconcileSystemBody, response: { 201: created } },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(
          await service.fromSystem(
            actorOf(request),
            request.params.id,
            request.body,
            metaOf(request),
          ),
        ),
  );
  app.get("/api/carrier-reconciliations/:id", { onRequest: sees, schema: file }, async (request) =>
    service.file(actorOf(request), request.params.id),
  );
  app.get(
    "/api/carrier-reconciliations/:id/rows",
    {
      onRequest: sees,
      schema: {
        ...{ params: idParam, querystring: reconcileRowsQuery },
        response: { 200: reconcileRowsSchema },
      },
    },
    async (request) => service.rows(actorOf(request), request.params.id, request.query),
  );
  app.post(
    "/api/carrier-reconciliations/:id/again",
    { onRequest, config: FILES_OFTEN, schema: file },
    async (request) => service.again(actorOf(request), request.params.id, metaOf(request)),
  );
  app.post(
    "/api/carrier-reconciliation-rows/:id/step",
    {
      onRequest,
      schema: { params: idParam, body: reconcileStepBody, response: { 200: reconcileRowSchema } },
    },
    async (request) =>
      service.follow(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
  app.post(
    "/api/carrier-reconciliation-rows/:id/hold",
    {
      onRequest,
      schema: { params: idParam, body: reconcileHoldBody, response: { 200: reconcileRowSchema } },
    },
    async (request) =>
      service.hold(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
}
