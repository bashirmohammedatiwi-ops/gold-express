/** شحنات التاجر من تطبيقه */
import {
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
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { forbidden } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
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

/** التاجر الموقوف يتابع الجاري ولا ينشئ جديداً */
const creates = [
  ...allowMember("shipments.create"),
  async (request: Parameters<typeof memberOf>[0]) => {
    if (!memberOf(request).isMerchantActive) {
      throw forbidden("الحساب متوقف، فلا تُنشأ شحنات جديدة. تواصل معنا");
    }
  },
];

export const merchantShipmentsModule: Module = {
  name: "merchant-shipments",
  register(app, { db, events, memberExporter }) {
    const reader = new OwnShipmentsReader(db);
    const writer = new OwnShipmentsWriter(db, events);
    ownShipmentExports(app, memberExporter, reader);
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
        onRequest: creates,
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
        onRequest: creates,
        schema: { body: messageBody, response: { 200: messageReadingSchema } },
      },
      async (request) =>
        readCustomerMessage(request.body.text, await openAreas(db, memberOf(request))),
    );
  },
};
