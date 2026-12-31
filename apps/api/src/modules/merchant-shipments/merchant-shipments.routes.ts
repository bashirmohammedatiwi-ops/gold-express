/** شحنات التاجر من تطبيقه */
import {
  goodsAskedSchema,
  idParam,
  lateShipmentBody,
  lateShipmentSchema,
  messageBody,
  messageReadingSchema,
  numberParam,
  ownAreaSchema,
  ownGoodsAskedQuery,
  ownPaperCheckBody,
  ownPaperMatches,
  ownParcelBody,
  ownQuoteBody,
  ownQuoteSchema,
  ownShipmentBody,
  ownShipmentCountsSchema,
  ownShipmentEditBody,
  ownShipmentListQuery,
  ownShipmentListSchema,
  ownShipmentSchema,
  PHOTO_LIMITS,
  photoSchema,
  photoSentQuery,
  readCustomerMessage,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import { metaOf } from "../../http/guards.ts";
import { allowMember, createsShipments, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { type Member, worksIn } from "../../lib/member.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { type OpenArea, openAreas } from "../areas/open-areas.ts";
import { PhotosService } from "../photos/photos.service.ts";
import { blankLabelRoutes } from "./blank-labels.routes.ts";
import { expireLate, LateShipments } from "./late-shipments.ts";
import { ownShipmentExports } from "./merchant-shipments.exports.ts";
import { PRINTERS } from "./own-shipment-view.ts";
import { OwnShipmentsReader } from "./own-shipments.reader.ts";
import { OwnShipmentsWriter } from "./own-shipments.writer.ts";
import { matchPapers } from "./paper-check.ts";
import { ofParcel } from "./parcel-photos.ts";
import { readyShipmentRoutes } from "./ready-shipments.ts";

const HOUR = 3_600_000;
/** محافظته أولاً: أكثر زبائنه فيها، واسم الحي الواحد يتكرر في محافظات. والتاجر لا يقرأ الفروع */
async function areasFor(db: Db, member: Member): Promise<OpenArea[]> {
  const [[home], open] = await Promise.all([
    db.asSystem((tx) =>
      tx
        .select({ governorate: branches.governorate })
        .from(branches)
        .where(eq(branches.id, member.branchId)),
    ),
    db.asMember(member, openAreas),
  ]);
  const isFar = ({ governorate }: OpenArea) => Number(governorate !== home?.governorate);
  return open
    .filter(({ governorate }) => worksIn(member, governorate))
    .sort((a, b) => isFar(a) - isFar(b));
}

/** يرسلها هاتف انتهت جلسة صاحبه، ويقرر فيها صاحب الحساب */
function lateRoutes(app: App, late: LateShipments): void {
  const owns = allowMember("account.own");
  app.post(
    "/api/merchant-app/late-shipments",
    {
      config: { rateLimit: { max: 300, timeWindow: "1 minute" } },
      schema: { body: lateShipmentBody, response: { 200: ok } },
    },
    async (request) => {
      await late.receive(request.body, metaOf(request));
      return done;
    },
  );
  app.get(
    "/api/merchant-app/late-shipments",
    { onRequest: owns, schema: { response: { 200: z.array(lateShipmentSchema) } } },
    async (request) => late.list(memberOf(request)),
  );
  app.post(
    "/api/merchant-app/late-shipments/:id/create",
    {
      onRequest: [...owns, ...createsShipments],
      schema: { params: idParam, response: { 201: ownShipmentSchema } },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await late.create(memberOf(request), request.params.id, metaOf(request))),
  );
  app.post(
    "/api/merchant-app/late-shipments/:id/delete",
    { onRequest: owns, schema: { params: idParam, response: { 200: ok } } },
    async (request) => {
      await late.delete(memberOf(request), request.params.id, metaOf(request));
      return done;
    },
  );
}

export const merchantShipmentsModule: Module = {
  name: "merchant-shipments",
  register(app, { db, config, events, background, memberExporter, photos }) {
    const reader = new OwnShipmentsReader(db, trackingBase(config));
    const writer = new OwnShipmentsWriter(db, events, trackingBase(config));
    ownShipmentExports(app, memberExporter, reader);
    const late = new LateShipments(db, writer, config.SECRETS_KEYS);
    lateRoutes(app, late);
    readyShipmentRoutes(app, db);
    blankLabelRoutes(app, db, writer, config);
    app.post(
      "/api/merchant-app/paper-check",
      {
        onRequest: allowMember(...PRINTERS),
        schema: { body: ownPaperCheckBody, response: { 200: ownPaperMatches } },
      },
      async (request) => matchPapers(db, memberOf(request), request.body),
    );
    background.add({ name: "late_shipments", everyMs: HOUR, run: () => expireLate(db) });
    const reads = allowMember("shipments.read");

    app.get(
      "/api/merchant-app/shipments",
      {
        onRequest: reads,
        schema: { querystring: ownShipmentListQuery, response: { 200: ownShipmentListSchema } },
      },
      async (request) => reader.list(memberOf(request), request.query),
    );
    app.get(
      "/api/merchant-app/shipment-counts",
      { onRequest: reads, schema: { response: { 200: ownShipmentCountsSchema } } },
      async (request) => reader.counts(memberOf(request)),
    );
    app.get(
      "/api/merchant-app/shipments/:number",
      { onRequest: reads, schema: { params: numberParam, response: { 200: ownShipmentSchema } } },
      async (request) => reader.get(memberOf(request), request.params.number),
    );
    app.post(
      "/api/merchant-app/shipments",
      {
        onRequest: createsShipments,
        schema: { body: ownShipmentBody, response: { 201: ownShipmentSchema } },
      },
      async (request, reply) =>
        reply
          .status(201)
          .send(await late.createOwn(memberOf(request), request.body, metaOf(request))),
    );
    app.put(
      "/api/merchant-app/shipments/:number",
      {
        onRequest: allowMember("shipments.create"),
        schema: {
          params: numberParam,
          body: ownShipmentEditBody,
          response: { 200: ownShipmentSchema },
        },
      },
      async (request) =>
        writer.edit(memberOf(request), request.params.number, request.body, metaOf(request)),
    );
    app.post(
      "/api/merchant-app/shipments/:number/parcels",
      {
        onRequest: createsShipments,
        schema: { params: numberParam, body: ownParcelBody, response: { 201: ownShipmentSchema } },
      },
      async (request, reply) => {
        const { number } = request.params;
        const added = writer.addParcel(memberOf(request), number, request.body, metaOf(request));
        return reply.status(201).send(await added);
      },
    );
    const files = new PhotosService(db, photos);
    app.post(
      "/api/merchant-app/shipments/:number/photos",
      {
        onRequest: allowMember(...PRINTERS),
        bodyLimit: PHOTO_LIMITS.bytes,
        config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
        schema: {
          params: numberParam,
          querystring: photoSentQuery,
          response: { 200: photoSchema },
        },
      },
      async (request) => {
        if (!Buffer.isBuffer(request.body)) throw invalidField("photo", "أرسل صورة");
        const member = memberOf(request);
        const { takenAt } = request.query;
        return files.receive(
          member,
          request.body,
          takenAt,
          ofParcel(member, request.params.number),
        );
      },
    );
    app.post(
      "/api/merchant-app/shipments/:number/cancel",
      {
        onRequest: allowMember("shipments.create"),
        schema: { params: numberParam, response: { 200: ownShipmentSchema } },
      },
      async (request) => writer.cancel(memberOf(request), request.params.number, metaOf(request)),
    );
    app.get(
      "/api/merchant-app/goods-asked",
      {
        onRequest: createsShipments,
        schema: { querystring: ownGoodsAskedQuery, response: { 200: goodsAskedSchema } },
      },
      async (request) => writer.asked(memberOf(request), request.query.storeId ?? null),
    );
    app.post(
      "/api/merchant-app/quote",
      {
        onRequest: allowMember("fee.read"),
        schema: { body: ownQuoteBody, response: { 200: ownQuoteSchema } },
      },
      async (request) => writer.quote(memberOf(request), request.body),
    );
    app.get(
      "/api/merchant-app/areas",
      {
        onRequest: allowMember("shipments.create"),
        schema: { response: { 200: z.array(ownAreaSchema) } },
      },
      async (request) => areasFor(db, memberOf(request)),
    );
    app.post(
      "/api/merchant-app/message-reading",
      {
        onRequest: createsShipments,
        schema: { body: messageBody, response: { 200: messageReadingSchema } },
      },
      async (request) =>
        readCustomerMessage(request.body.text, await areasFor(db, memberOf(request))),
    );
  },
};
