/** محطة المسح */
import {
  closeSessionBody,
  idParam,
  missingItemSchema,
  scanBody,
  scanListQuery,
  scanListSchema,
  scanRefusalsQuery,
  scanRefusalsSchema,
  scanResultSchema,
  scanSessionBody,
  scanSessionListQuery,
  scanSessionListSchema,
  scanSessionSchema,
} from "@dahab/shared";
import { z } from "zod";
import { actorOf, allow } from "../../http/guards.ts";
import { created, type Module } from "../../http/module.ts";
import { AppError } from "../../lib/errors.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { scanExports } from "./scans.exports.ts";
import { ScansService } from "./scans.service.ts";

export const scansModule: Module = {
  name: "scans",
  register(app, { db, events, exporter }) {
    const scans = new ScansService(db, new OperationsService(db, events));
    scanExports(app, exporter, scans);

    // أي العملين يحق له يُفحص داخل الخدمة، لأن الشاهد يمسح الباقي مع المندوب وحده
    const work = allow("shipments.store", "couriers.witness");
    const read = allow("branches.read", "shipments.store", "couriers.witness");

    app.get(
      "/api/scan-sessions",
      {
        onRequest: read,
        schema: { querystring: scanSessionListQuery, response: { 200: scanSessionListSchema } },
      },
      async (request) => scans.list(actorOf(request), request.query),
    );
    app.get(
      "/api/scans",
      {
        onRequest: read,
        schema: { querystring: scanListQuery, response: { 200: scanListSchema } },
      },
      async (request) => scans.log(actorOf(request), request.query),
    );
    app.get(
      "/api/scan-refusals",
      {
        onRequest: read,
        schema: { querystring: scanRefusalsQuery, response: { 200: scanRefusalsSchema } },
      },
      async (request) => scans.refusals(actorOf(request), request.query),
    );
    app.post(
      "/api/scan-sessions",
      { onRequest: work, schema: { body: scanSessionBody, response: { 201: created } } },
      async (request, reply) =>
        reply.status(201).send(await scans.open(actorOf(request), request.body)),
    );
    app.get(
      "/api/scan-sessions/:id",
      { onRequest: read, schema: { params: idParam, response: { 200: scanSessionSchema } } },
      async (request) => scans.get(actorOf(request), request.params.id),
    );
    app.get(
      "/api/scan-sessions/:id/waiting",
      {
        onRequest: read,
        schema: { params: idParam, response: { 200: z.array(missingItemSchema) } },
      },
      async (request) => scans.waiting(actorOf(request), request.params.id),
    );
    app.post(
      "/api/scan-sessions/:id/scans",
      {
        onRequest: work,
        schema: {
          params: idParam,
          body: scanBody.extend({ expectedUserId: z.uuid().optional() }),
          response: { 200: scanResultSchema },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        const { expectedUserId, ...entry } = request.body;
        // جلسة المتصفح قد تتبدّل أثناء انتظار الشبكة. هوية المنفذ من الجلسة وحدها.
        if (expectedUserId && actor.id !== expectedUserId)
          throw new AppError(
            409,
            "work_changed",
            "تغيّر حساب الموظف. افتح حساب المسح الأصلي للمتابعة.",
          );
        return scans.scan(actor, request.params.id, entry);
      },
    );
    app.post(
      "/api/scan-sessions/:id/close",
      {
        onRequest: work,
        schema: {
          params: idParam,
          body: closeSessionBody,
          response: { 200: z.object({ missing: z.number().int() }) },
        },
      },
      async (request) => scans.close(actorOf(request), request.params.id, request.body),
    );
  },
};
