/** المناطق */
import {
  areaCreateBody,
  areaSchema,
  areaUpdateBody,
  areaZonesBody,
  areaZonesSchema,
  idParam,
  SETUP_FILE_LABELS,
  SETUP_LIMITS,
  setupFileQuery,
  setupResultSchema,
  setupTemplate,
} from "@dahab/shared";
import { z } from "zod";
import { sendFile } from "../../exports/exporter.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { SetupFiles, templateDocument } from "../../lib/tables/setup-file.ts";
import { receiveAreas } from "./area-file.ts";
import { areaExports } from "./areas.exports.ts";
import { AreasService } from "./areas.service.ts";

export const areasModule: Module = {
  name: "areas",
  register(app, { db, exporter, renderer }) {
    const areas = new AreasService(db);
    const files = new SetupFiles(db);
    areaExports(app, exporter, areas);

    app.get(
      "/api/areas",
      { onRequest: allow("branches.read"), schema: { response: { 200: z.array(areaSchema) } } },
      async (request) => areas.list(actorOf(request)),
    );
    app.post(
      "/api/areas",
      {
        onRequest: allow("prices.write"),
        schema: { body: areaCreateBody, response: { 201: created } },
      },
      async (request, reply) =>
        reply.status(201).send(await areas.create(actorOf(request), request.body, metaOf(request))),
    );
    app.get(
      "/api/areas/template",
      { onRequest: allow("prices.write"), schema: {} },
      async (_request, reply) => {
        const document = templateDocument(SETUP_FILE_LABELS.areas, setupTemplate("areas"));
        const { bytes } = await renderer.render(document, "xlsx");
        return sendFile(reply, { bytes, fileName: "قالب المناطق.xlsx" });
      },
    );
    app.put(
      "/api/areas/file",
      {
        onRequest: allow("prices.write"),
        bodyLimit: SETUP_LIMITS.bytes,
        config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
        schema: { querystring: setupFileQuery, response: { 200: setupResultSchema } },
      },
      async (request) => {
        const { query, body: bytes } = request;
        if (!Buffer.isBuffer(bytes)) throw invalidField("file", "أرسل ملفاً");
        return receiveAreas(files, actorOf(request), { ...query, bytes }, metaOf(request));
      },
    );
    app.put(
      "/api/areas/zones",
      {
        onRequest: allow("prices.write"),
        schema: { body: areaZonesBody, response: { 200: areaZonesSchema } },
      },
      async (request) => areas.setZones(actorOf(request), request.body, metaOf(request)),
    );
    app.patch(
      "/api/areas/:id",
      {
        onRequest: allow("prices.write"),
        schema: { params: idParam, body: areaUpdateBody, response: { 200: ok } },
      },
      async (request) => {
        await areas.update(actorOf(request), request.params.id, request.body, metaOf(request));
        return done;
      },
    );
  },
};
