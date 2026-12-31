import {
  idText,
  isShipmentNumber,
  LABEL_PAPERS,
  normalizeCode,
  ownShipmentBody,
  ownShipmentSchema,
} from "@dahab/shared";
import { z } from "zod";
import type { Config } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import { createsShipments, memberOf } from "../../http/member-guard.ts";
import type { App } from "../../http/module.ts";
import { sendBlankLabels } from "../labels/label-file.ts";
import { checkLabel, issueLabels, MOST_IN_BATCH, recentBatches, sheetOf } from "./blank-labels.ts";
import type { OwnShipmentsWriter } from "./own-shipments.writer.ts";

const base = "/api/merchant-app/blank-labels";
const storeId = z.number().int().positive().max(2147483647).nullable();
const requestId = z.uuid();
const code = z
  .string()
  .max(32)
  .transform(normalizeCode)
  .refine((value) => /^\d{10,16}$/.test(value) && isShipmentNumber(value), "تحقق من رقم الملصق");
const count = z.number().int().min(1).max(MOST_IN_BATCH);

export function blankLabelRoutes(app: App, db: Db, writer: OwnShipmentsWriter, config: Config) {
  app.get(
    base,
    {
      onRequest: createsShipments,
      schema: {
        querystring: z.object({ storeId: idText.optional() }),
        response: {
          200: z.object({
            batches: z.array(
              z.object({
                requestId,
                createdAt: z.iso.datetime(),
                count,
                remaining: z.number().int().min(0).max(MOST_IN_BATCH),
              }),
            ),
          }),
        },
      },
    },
    async (request, reply) => {
      reply.header("Cache-Control", "no-store");
      const member = memberOf(request);
      return db.asMember(member, (tx) => recentBatches(tx, member, request.query.storeId ?? null));
    },
  );
  app.post(
    base,
    {
      onRequest: createsShipments,
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        body: z.object({ storeId, requestId, count }).strict(),
        response: { 200: z.object({ numbers: z.array(z.string()) }) },
      },
    },
    async (request) => {
      const member = memberOf(request);
      return db.asMember(member, (tx) => issueLabels(tx, member, request.body));
    },
  );
  app.get(
    `${base}/:requestId`,
    {
      onRequest: createsShipments,
      config: { rateLimit: { max: 30, timeWindow: "1 minute" } },
      schema: {
        params: z.object({ requestId }),
        querystring: z.object({ paper: z.enum(LABEL_PAPERS) }),
      },
    },
    async (request, reply) => {
      const member = memberOf(request);
      const sheet = await db.asMember(member, (tx) =>
        sheetOf(tx, member, request.params.requestId),
      );
      return sendBlankLabels(reply, sheet, request.query.paper, config);
    },
  );
  app.post(
    `${base}/check`,
    {
      onRequest: createsShipments,
      schema: {
        body: z.object({ storeId, number: code }).strict(),
        response: { 200: z.object({ number: z.string() }) },
      },
    },
    async (request) => {
      const member = memberOf(request);
      return db.asMember(member, (tx) =>
        checkLabel(tx, member, request.body.storeId, request.body.number),
      );
    },
  );
  // مسار مستقل: لو سبق تحديث الهاتف تحديث الخادم لا يُتجاهل الرقم ويصدر رقم آخر.
  app.post(
    `${base}/shipments`,
    {
      onRequest: createsShipments,
      schema: {
        body: ownShipmentBody.safeExtend({ labelNumber: code }),
        response: { 201: ownShipmentSchema },
      },
    },
    async (request, reply) => {
      const member = memberOf(request);
      const { labelNumber, ...shipment } = request.body;
      const made = await db.asMember(member, (tx) =>
        writer.createIn(tx, member, shipment, metaOf(request), labelNumber),
      );
      return reply.status(201).send(made);
    },
  );
}
