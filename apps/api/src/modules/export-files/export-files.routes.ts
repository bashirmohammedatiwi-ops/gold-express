/** ملفات المستخدم، وطلبات التنزيل فوق الحد، وسجل التنزيلات */
import {
  downloadLogQuery,
  EXPORT_STATES,
  type ExportRecord,
  exportFileListQuery,
  exportFileListSchema,
  exportRecordListSchema,
  exportRefuseBody,
  idParam,
} from "@dahab/shared";
import { FORMATS } from "../../exports/definition.ts";
import { type Column, sheet } from "../../exports/document.ts";
import { sendFile } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow, metaOf, ready } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { ExportFilesService } from "./export-files.service.ts";

const LOG: Column<ExportRecord>[] = [
  { label: "الوقت", kind: "moment", value: (f) => f.createdAt },
  { label: "من", value: (f) => f.userName },
  { label: "الدور", value: (f) => f.roleLabel, excelOnly: true },
  { label: "المكان", value: (f) => f.place },
  { label: "الملف", value: (f) => f.title },
  { label: "الفلاتر", width: 30, value: (f) => f.filters },
  { label: "الشكل", width: 8, value: (f) => FORMATS[f.format].label },
  { label: "الأسطر", kind: "number", value: (f) => f.rows, total: true },
  { label: "الحالة", width: 14, value: (f) => EXPORT_STATES[f.state] },
  { label: "هواتف كاملة", width: 12, value: (f) => (f.hasPhones ? "نعم" : null) },
  { label: "السبب", value: (f) => f.reason },
];

export const exportFilesModule: Module = {
  name: "export-files",
  register(app, { db, exporter, files }) {
    const service = new ExportFilesService(db, exporter, files);

    app.get(
      "/api/export-files",
      {
        onRequest: ready,
        schema: { querystring: exportFileListQuery, response: { 200: exportFileListSchema } },
      },
      async (request) => service.mine(actorOf(request), request.query.cursor),
    );
    app.get(
      "/api/export-files/:id/content",
      { onRequest: ready, schema: { params: idParam } },
      async (request, reply) =>
        sendFile(reply, await service.open(actorOf(request), request.params.id, metaOf(request))),
    );
    app.post(
      "/api/export-files/:id/ask",
      { onRequest: ready, schema: { params: idParam, response: { 200: ok } } },
      async (request) => {
        await service.ask(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );

    app.get(
      "/api/export-requests",
      {
        onRequest: allow("exports.approve"),
        schema: { querystring: exportFileListQuery, response: { 200: exportRecordListSchema } },
      },
      async (request) => service.asked(actorOf(request), request.query.cursor),
    );
    app.post(
      "/api/export-requests/:id/approve",
      {
        onRequest: allow("exports.approve"),
        schema: { params: idParam, response: { 200: ok } },
      },
      async (request) => {
        await service.approve(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/export-requests/:id/refuse",
      {
        onRequest: allow("exports.approve"),
        schema: { params: idParam, body: exportRefuseBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await service.refuse(actorOf(request), params.id, body.note, metaOf(request));
        return done;
      },
    );

    app.get(
      "/api/downloads",
      {
        onRequest: allow("audit.read"),
        schema: { querystring: downloadLogQuery, response: { 200: exportRecordListSchema } },
      },
      async (request) => service.log(actorOf(request), request.query),
    );
    exporter.route(app, {
      name: "downloads",
      permissions: ["audit.read"],
      query: downloadLogQuery.omit({ cursor: true }),
      filters: ({ branchId, userId, notable }) => [
        ["الفرع", named("branch", branchId)],
        ["الموظف", named("user", userId)],
        ["يستحق النظر", notable ? "نعم" : undefined],
      ],
      read: async (actor, query, maxRows) => {
        const { items, nextCursor } = await service.log(actor, query, maxRows);
        return {
          title: "سجل التنزيلات",
          sheets: [sheet("التنزيلات", LOG, items)],
          complete: nextCursor === null,
        };
      },
    });
  },
};
