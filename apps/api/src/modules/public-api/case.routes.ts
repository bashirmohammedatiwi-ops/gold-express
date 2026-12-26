/** مشكلة في شحنة: يفتحها نظام التاجر بصورها، ويقرأ أين وصلت وماذا قررنا */

import { randomUUID } from "node:crypto";
import {
  type ApiCasePage,
  type ApiCases,
  apiCaseBody,
  apiCasePageSchema,
  apiCaseQuery,
  apiCasesSchema,
  apiPhotoSchema,
  idParam,
  PHOTO_LIMITS,
  PHOTO_TYPES,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { OwnTicketsService } from "../merchant-help/own-tickets.service.ts";
import type { PhotosService } from "../photos/photos.service.ts";
import { findCase, listCases } from "./api-cases.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { ApiProblem } from "./api-problem.ts";

interface Needs {
  db: Db;
  tickets: OwnTicketsService;
  photos: PhotosService;
}
export function caseRoutes(v1: App, liveOnly: ApiGuard, { db, tickets, photos }: Needs): void {
  const reports = liveOnly("tickets.open", "claims.open");
  v1.post(
    "/photos",
    {
      onRequest: reports,
      bodyLimit: PHOTO_LIMITS.bytes,
      schema: { consumes: [...PHOTO_TYPES], body: z.unknown(), response: { 201: apiPhotoSchema } },
    },
    async (request, reply) => {
      if (!Buffer.isBuffer(request.body)) throw new ApiProblem(415, "not_a_photo");
      const { id } = await photos.receive(keyOf(request).member, request.body, undefined);
      return reply.status(201).send({ id });
    },
  );
  v1.post(
    "/cases",
    {
      onRequest: reports,
      schema: { body: apiCaseBody, response: { 200: apiCasePageSchema, 201: apiCasePageSchema } },
    },
    async (request, reply) => {
      const { member } = keyOf(request);
      const { number, problem, text, photo_ids } = request.body;
      const { isNew, ticket } = await tickets.report(
        member,
        {
          ...{ requestId: randomUUID(), number, problem, text, photoIds: photo_ids },
          ...{ payoutId: null, isCourier: false },
        },
        metaOf(request),
      );
      return reply.status(isNew ? 201 : 200).send(await findCase(db, member, ticket.id));
    },
  );
  v1.get(
    "/cases",
    {
      onRequest: reports,
      schema: { querystring: apiCaseQuery, response: { 200: apiCasesSchema } },
    },
    async (request): Promise<ApiCases> => listCases(db, keyOf(request).member, request.query),
  );
  v1.get(
    "/cases/:id",
    { onRequest: reports, schema: { params: idParam, response: { 200: apiCasePageSchema } } },
    async (request): Promise<ApiCasePage> => findCase(db, keyOf(request).member, request.params.id),
  );
}
