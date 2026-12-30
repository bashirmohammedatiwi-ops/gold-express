/** رفع الشحنات بملف Excel: من تطبيق التاجر، ومن موظفنا عنه. الطريق واحد ومن رفعه مختلف */
import {
  canQuickEnter,
  idParam,
  memberUploadLinesSchema,
  staffUploadColumnsBody,
  staffUploadCreateBody,
  staffUploadLineBody,
  staffUploadSchema,
  staffUploadSentQuery,
  UPLOAD_LIMITS,
  uploadColumnsBody,
  uploadCreateBody,
  uploadLineBody,
  uploadLineParam,
  uploadLinesQuery,
  uploadLinesSchema,
  uploadLogQuery,
  uploadLogSchema,
  uploadProgressSchema,
  uploadSchema,
  uploadSentQuery,
  uploadSummarySchema,
} from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { sendFile } from "../../exports/exporter.ts";
import type { Renderer } from "../../exports/renderer.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { allowMember, createsShipments, memberOf } from "../../http/member-guard.ts";
import type { App, Module } from "../../http/module.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { trackingBase } from "../../lib/tracking-link.ts";
import { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { ShipmentWriter } from "../shipments/shipment-writer.service.ts";
import { staffUploadExports, uploadExports, uploadTemplate } from "./shipment-uploads.exports.ts";
import { deleteOldUploads, ShipmentUploads } from "./shipment-uploads.service.ts";
import { createFrom } from "./upload-creator.ts";
import { uploadLog } from "./upload-view.ts";
import { memberUploader, staffUploader, type Uploader } from "./uploader.ts";

const HOUR = 3_600_000;

export const shipmentUploadsModule: Module = {
  name: "shipment-uploads",
  register(app, { db, config, events, background, exporter, memberExporter, renderer }) {
    const uploads = new ShipmentUploads();
    background.add({ name: "old_uploads", everyMs: HOUR, run: () => deleteOldUploads(db) });

    const ownWriter = new OwnShipmentsWriter(db, events, trackingBase(config));
    const asMember = (request: FastifyRequest) => memberUploader(db, ownWriter, memberOf(request));
    uploadExports(app, memberExporter, (member) => memberUploader(db, ownWriter, member), uploads);
    memberRoutes(app, uploads, asMember);
    sharedRoutes(app, {
      ...{ base: "/api/merchant-app/shipment-uploads", uploads, renderer, byOf: asMember },
      ...{ reads: allowMember("shipments.create"), creates: createsShipments },
      schema: uploadSchema,
    });

    const writer = new ShipmentWriter(db, events);
    const asStaff = (request: FastifyRequest) => staffUploader(db, writer, actorOf(request));
    const onRequest = allow("shipments.write");
    staffUploadExports(app, exporter, (actor) => staffUploader(db, writer, actor), uploads, db);
    app.post(
      "/api/shipment-uploads",
      {
        ...{ onRequest, bodyLimit: UPLOAD_LIMITS.bytes, config: OFTEN },
        schema: { querystring: staffUploadSentQuery, response: { 201: staffUploadSchema } },
      },
      async (request, reply) => {
        const { name, store = null, merchantId, expectedOriginBranchId } = request.query;
        const about = { name, store, merchantId, expectedOriginBranchId };
        const upload = await uploads.receive(
          asStaff(request),
          fileIn(request),
          about,
          metaOf(request),
        );
        return reply.status(201).send(upload);
      },
    );
    app.get(
      "/api/shipment-uploads",
      { onRequest, schema: { querystring: uploadLogQuery, response: { 200: uploadLogSchema } } },
      async (request) => {
        const actor = actorOf(request);
        return db.asActor(actor, (tx) => uploadLog(tx, actor, request.query));
      },
    );
    sharedRoutes(app, {
      ...{ base: "/api/shipment-uploads", uploads, renderer, byOf: asStaff },
      ...{
        reads: onRequest,
        creates: [
          ...onRequest,
          async (request: FastifyRequest) => {
            if (!canQuickEnter(actorOf(request))) throw forbidden();
          },
        ],
        schema: staffUploadSchema,
      },
    });
  },
};

/** للعنوان الواحد، وقد يخرج منه فرع كله أو تجار كثيرون */
const OFTEN = { rateLimit: { max: 60, timeWindow: "1 minute" } };

function fileIn({ body }: FastifyRequest): Buffer {
  if (!Buffer.isBuffer(body)) throw invalidField("file", "أرسل ملفاً");
  return body;
}

function memberRoutes(
  app: App,
  uploads: ShipmentUploads,
  asMember: (request: FastifyRequest) => Uploader,
): void {
  app.post(
    "/api/merchant-app/shipment-uploads",
    {
      ...{ onRequest: createsShipments, bodyLimit: UPLOAD_LIMITS.bytes, config: OFTEN },
      schema: { querystring: uploadSentQuery, response: { 201: uploadSchema } },
    },
    async (request, reply) => {
      const { name, store = null } = request.query;
      const about = { name, store, merchantId: memberOf(request).merchantId };
      const upload = await uploads.receive(
        asMember(request),
        fileIn(request),
        about,
        metaOf(request),
      );
      return reply.status(201).send(upload);
    },
  );
  app.get(
    "/api/merchant-app/shipment-uploads",
    {
      onRequest: allowMember("shipments.create"),
      schema: { response: { 200: z.array(uploadSummarySchema) } },
    },
    async (request) => uploads.list(asMember(request)),
  );
}

type Guard = ReturnType<typeof allow> | ReturnType<typeof allowMember>;
interface Side {
  base: "/api/shipment-uploads" | "/api/merchant-app/shipment-uploads";
  uploads: ShipmentUploads;
  renderer: Pick<Renderer, "render">;
  byOf: (request: FastifyRequest) => Uploader;
  reads: Guard;
  creates: Guard;
  /** تطبيق التاجر لا يحتاج اسم تاجره */
  schema: typeof uploadSchema | typeof staffUploadSchema;
}

/** ملف واحد بعد رفعه */
function sharedRoutes(
  app: App,
  { base, uploads, renderer, byOf, reads: onRequest, creates, schema }: Side,
): void {
  const staff = base === "/api/shipment-uploads";
  app.get(`${base}/template`, { onRequest, schema: {} }, async (_request, reply) => {
    const { bytes } = await renderer.render(uploadTemplate, "xlsx");
    return sendFile(reply, { bytes, fileName: "نموذج-شحنات.xlsx" });
  });
  app.get(
    `${base}/:id`,
    { onRequest, schema: { params: idParam, response: { 200: schema } } },
    async (request) => uploads.get(byOf(request), request.params.id),
  );
  app.get(
    `${base}/:id/lines`,
    {
      onRequest,
      schema: {
        params: idParam,
        querystring: uploadLinesQuery,
        response: { 200: staff ? uploadLinesSchema : memberUploadLinesSchema },
      },
    },
    async (request) => uploads.lines(byOf(request), request.params.id, request.query),
  );
  app.put(
    `${base}/:id/columns`,
    {
      onRequest,
      schema: {
        params: idParam,
        body: staff ? staffUploadColumnsBody : uploadColumnsBody,
        response: { 200: schema },
      },
    },
    async (request) => uploads.setColumns(byOf(request), request.params.id, request.body),
  );
  app.patch(
    `${base}/:id/lines/:line`,
    {
      onRequest,
      schema: {
        params: uploadLineParam,
        body: staff ? staffUploadLineBody : uploadLineBody,
        response: { 200: schema },
      },
    },
    async (request) => uploads.fixLine(byOf(request), request.params, request.body),
  );
  app.post(
    `${base}/:id/create`,
    {
      onRequest: creates,
      schema: {
        params: idParam,
        body: staff ? staffUploadCreateBody : uploadCreateBody,
        response: { 200: uploadProgressSchema },
      },
    },
    async (request) => {
      if (
        staff &&
        "expectedUserId" in request.body &&
        request.body.expectedUserId !== undefined &&
        request.body.expectedUserId !== actorOf(request).id
      )
        throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح الملف مجدداً من حسابك.");
      return createFrom(
        byOf(request),
        request.params.id,
        request.body.withDoubtful,
        metaOf(request),
        staff &&
          "expectedReviewVersion" in request.body &&
          typeof request.body.expectedReviewVersion === "string"
          ? request.body.expectedReviewVersion
          : undefined,
      );
    },
  );
}
