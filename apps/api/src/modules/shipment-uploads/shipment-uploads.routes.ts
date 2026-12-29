/** رفع الشحنات بملف Excel من تطبيق التاجر */
import {
  idParam,
  UPLOAD_LIMITS,
  uploadColumnsBody,
  uploadCreateBody,
  uploadProgressSchema,
  uploadRowBody,
  uploadRowParam,
  uploadSchema,
  uploadSentQuery,
  uploadSummarySchema,
} from "@dahab/shared";
import { z } from "zod";
import { sendFile } from "../../exports/exporter.ts";
import { metaOf } from "../../http/guards.ts";
import { allowMember, createsShipments, memberOf } from "../../http/member-guard.ts";
import type { Module } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { uploadExports, uploadTemplate } from "./shipment-uploads.exports.ts";
import { deleteOldUploads, ShipmentUploads } from "./shipment-uploads.service.ts";
import { UploadCreator } from "./upload-creator.ts";

const HOUR = 3_600_000;

export const shipmentUploadsModule: Module = {
  name: "shipment-uploads",
  register(app, { db, config, events, background, memberExporter, renderer }) {
    const uploads = new ShipmentUploads(db);
    const creator = new UploadCreator(db, new OwnShipmentsWriter(db, events, trackingBase(config)));
    background.add({ name: "old_uploads", everyMs: HOUR, run: () => deleteOldUploads(db) });
    uploadExports(app, memberExporter, uploads);
    const onRequest = allowMember("shipments.create");

    app.post(
      "/api/merchant-app/shipment-uploads",
      {
        onRequest: createsShipments,
        bodyLimit: UPLOAD_LIMITS.bytes,
        config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
        schema: { querystring: uploadSentQuery, response: { 201: uploadSchema } },
      },
      async (request, reply) => {
        if (!Buffer.isBuffer(request.body)) throw invalidField("file", "أرسل ملفاً");
        const { body, query } = request;
        const upload = await uploads.receive(memberOf(request), body, query, metaOf(request));
        return reply.status(201).send(upload);
      },
    );
    app.get(
      "/api/merchant-app/shipment-uploads",
      { onRequest, schema: { response: { 200: z.array(uploadSummarySchema) } } },
      async (request) => uploads.list(memberOf(request)),
    );
    app.get(
      "/api/merchant-app/shipment-uploads/template",
      { onRequest, schema: {} },
      async (_request, reply) => {
        const { bytes } = await renderer.render(uploadTemplate, "xlsx");
        return sendFile(reply, { bytes, fileName: "نموذج-شحنات.xlsx" });
      },
    );
    app.get(
      "/api/merchant-app/shipment-uploads/:id",
      { onRequest, schema: { params: idParam, response: { 200: uploadSchema } } },
      async (request) => uploads.get(memberOf(request), request.params.id),
    );
    app.put(
      "/api/merchant-app/shipment-uploads/:id/columns",
      {
        onRequest,
        schema: { params: idParam, body: uploadColumnsBody, response: { 200: uploadSchema } },
      },
      async (request) => uploads.setColumns(memberOf(request), request.params.id, request.body),
    );
    app.put(
      "/api/merchant-app/shipment-uploads/:id/rows/:line",
      {
        onRequest,
        schema: { params: uploadRowParam, body: uploadRowBody, response: { 200: uploadSchema } },
      },
      async (request) => {
        const { id, line } = request.params;
        return uploads.correct(memberOf(request), id, line, request.body);
      },
    );
    app.post(
      "/api/merchant-app/shipment-uploads/:id/create",
      {
        onRequest: createsShipments,
        schema: {
          params: idParam,
          body: uploadCreateBody,
          response: { 200: uploadProgressSchema },
        },
      },
      async (request) => {
        const { params, body } = request;
        return creator.create(memberOf(request), params.id, body.withDoubtful, metaOf(request));
      },
    );
  },
};
