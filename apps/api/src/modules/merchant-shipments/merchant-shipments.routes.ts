/** شحنات التاجر من تطبيقه */
import {
  idParam,
  lateShipmentBody,
  lateShipmentSchema,
  messageBody,
  messageReadingSchema,
  numberParam,
  ownAreaSchema,
  ownQuoteBody,
  ownQuoteSchema,
  ownShipmentBody,
  ownShipmentCountsSchema,
  ownShipmentEditBody,
  ownShipmentListQuery,
  ownShipmentListSchema,
  ownShipmentSchema,
  readCustomerMessage,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import { metaOf } from "../../http/guards.ts";
import { allowMember, createsShipments, DEVICE_COOKIE, memberOf } from "../../http/member-guard.ts";
import { type App, done, type Module, ok } from "../../http/module.ts";
import type { Member } from "../../lib/member.ts";
import { LateShipments } from "./late-shipments.ts";
import { ownShipmentExports } from "./merchant-shipments.exports.ts";
import { OwnShipmentsReader } from "./own-shipments.reader.ts";
import { OwnShipmentsWriter } from "./own-shipments.writer.ts";

const openAreas = (db: Db, member: Member) =>
  db.asMember(member, (tx) =>
    tx
      .select({ id: areas.id, name: areas.name, governorate: areas.governorate })
      .from(areas)
      .where(eq(areas.isActive, true))
      .orderBy(areas.governorate, areas.name),
  );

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
      await late.receive(request.cookies[DEVICE_COOKIE], request.body, metaOf(request));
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
  register(app, { db, events, memberExporter }) {
    const reader = new OwnShipmentsReader(db);
    const writer = new OwnShipmentsWriter(db, events);
    ownShipmentExports(app, memberExporter, reader);
    lateRoutes(app, new LateShipments(db, writer));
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
          .send(await writer.create(memberOf(request), request.body, metaOf(request))),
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
      "/api/merchant-app/shipments/:number/cancel",
      {
        onRequest: allowMember("shipments.create"),
        schema: { params: numberParam, response: { 200: ownShipmentSchema } },
      },
      async (request) => writer.cancel(memberOf(request), request.params.number, metaOf(request)),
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
      async (request) => openAreas(db, memberOf(request)),
    );
    app.post(
      "/api/merchant-app/message-reading",
      {
        onRequest: createsShipments,
        schema: { body: messageBody, response: { 200: messageReadingSchema } },
      },
      async (request) =>
        readCustomerMessage(request.body.text, await openAreas(db, memberOf(request))),
    );
  },
};
