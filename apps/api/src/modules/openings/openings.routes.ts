/** نقل فرع من النظام القديم: ملفاته، وليلته، وأرقام الإدارة، والموافقة عليه وإلغاؤه */
import {
  idParam,
  labelsQuery,
  OPENING_FILE_LABELS,
  OPENING_LIMITS,
  openingBookedBody,
  openingCallBody,
  openingCallParams,
  openingCountBody,
  openingDebtBody,
  openingDebtParams,
  openingFiguresBody,
  openingFileParams,
  openingFileQuery,
  openingGapBody,
  openingKindParams,
  openingMerchantsSchema,
  openingPersonParams,
  openingPersonSchema,
  openingReasonBody,
  openingRowSchema,
  openingRowsQuery,
  openingScanBody,
  openingScanSchema,
  openingSchema,
  openingSignBody,
  openingStartBody,
  openingSummarySchema,
  type Permission,
} from "@dahab/shared";
import { z } from "zod";
import { sendFile } from "../../exports/exporter.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { invalidField } from "../../lib/errors.ts";
import { sendLabels } from "../labels/label-file.ts";
import { OpeningApproval } from "./opening-approval.service.ts";
import { OpeningCancel } from "./opening-cancel.service.ts";
import { OpeningCounts } from "./opening-counts.service.ts";
import { deleteOldFiles, OpeningFiles } from "./opening-files.service.ts";
import { openingLabels } from "./opening-labels.ts";
import { OpeningOffice } from "./opening-office.service.ts";
import { OpeningScans } from "./opening-scans.ts";
import { openingExports, templateOf } from "./openings.exports.ts";
import { Openings } from "./openings.service.ts";
import { reviewPapers } from "./papers/review-papers.ts";
import { sendPapers } from "./papers/send-papers.ts";

const SEES: [Permission, ...Permission[]] = [
  "openings.prepare",
  "openings.sign",
  "openings.check",
  "openings.approve",
];
/** ومن يعدّ صندوقه أو يشهد عليه يرى حالها، لا ملفاتها */
const JOINS: [Permission, ...Permission[]] = [...SEES, "cash.receive", "couriers.witness"];
const HOUR = 3_600_000;

export const openingsModule: Module = {
  name: "openings",
  register(app, { db, config, exporter, renderer, background }) {
    const openings = new Openings(db);
    const files = new OpeningFiles(db);
    const scans = new OpeningScans(db);
    const counts = new OpeningCounts(db);
    const office = new OpeningOffice(db);
    const approval = new OpeningApproval(db);
    const cancelling = new OpeningCancel(db);
    openingExports(app, exporter, openings, SEES);
    background.add({ name: "old_opening_files", everyMs: HOUR, run: () => deleteOldFiles(db) });

    app.get(
      "/api/openings",
      { onRequest: allow(...JOINS), schema: { response: { 200: z.array(openingSummarySchema) } } },
      async (request) => openings.list(actorOf(request)),
    );
    app.post(
      "/api/openings",
      {
        onRequest: allow("openings.prepare", "openings.approve"),
        schema: { body: openingStartBody, response: { 201: openingSchema } },
      },
      async (request, reply) => {
        const { branchId } = request.body;
        return reply
          .status(201)
          .send(await openings.start(actorOf(request), branchId, metaOf(request)));
      },
    );
    app.get(
      "/api/openings/templates/:kind",
      { onRequest: allow(...SEES), schema: { params: openingKindParams } },
      async (request, reply) => {
        const { kind } = request.params;
        const { bytes } = await renderer.render(templateOf(kind), "xlsx");
        return sendFile(reply, { bytes, fileName: `قالب ${OPENING_FILE_LABELS[kind]}.xlsx` });
      },
    );
    app.delete(
      "/api/openings/:id",
      {
        onRequest: allow("openings.prepare", "openings.approve"),
        schema: { params: idParam, response: { 200: ok } },
      },
      async (request) => {
        await openings.remove(actorOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
    app.put(
      "/api/openings/:id/files/:kind",
      {
        onRequest: allow("openings.prepare"),
        bodyLimit: OPENING_LIMITS.bytes,
        config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
        schema: {
          params: openingFileParams,
          querystring: openingFileQuery,
          response: { 200: openingSchema },
        },
      },
      async (request) => {
        const { params, query, body: bytes } = request;
        if (!Buffer.isBuffer(bytes)) throw invalidField("file", "أرسل ملفاً");
        const actor = actorOf(request);
        await files.receive(actor, params, { bytes, name: query.name }, metaOf(request));
        return openings.get(actor, params.id);
      },
    );
    app.get(
      "/api/openings/:id/rows",
      {
        onRequest: allow(...SEES),
        schema: {
          params: idParam,
          querystring: openingRowsQuery,
          response: { 200: z.array(openingRowSchema) },
        },
      },
      async (request) => openings.rows(actorOf(request), request.params.id, request.query),
    );
    app.get(
      "/api/openings/:id/papers",
      { onRequest: allow(...SEES), schema: { params: idParam } },
      async (request, reply) => {
        const { params } = request;
        const pile = await reviewPapers(db, actorOf(request), params.id, metaOf(request));
        return sendPapers(reply, pile.papers, `كشوف تجار ${pile.branchName}`);
      },
    );
    app.post(
      "/api/opening-scans",
      {
        onRequest: allow("shipments.store"),
        schema: { body: openingScanBody, response: { 200: openingScanSchema } },
      },
      async (request) => scans.scan(actorOf(request), request.body),
    );
    app.get(
      "/api/opening-labels",
      { onRequest: allow("shipments.store"), schema: { querystring: labelsQuery } },
      async (request, reply) => {
        const { numbers } = request.query;
        return sendLabels(reply, await openingLabels(db, actorOf(request), numbers), config);
      },
    );
    app.get(
      "/api/openings/:id",
      {
        onRequest: allow(...JOINS),
        schema: { params: idParam, response: { 200: openingSchema } },
      },
      async (request) => openings.get(actorOf(request), request.params.id),
    );
    app.get(
      "/api/openings/:id/people",
      {
        onRequest: allow(...JOINS),
        schema: { params: idParam, response: { 200: z.array(openingPersonSchema) } },
      },
      async (request) => openings.people(actorOf(request), request.params.id),
    );
    app.post(
      "/api/openings/:id/merchants",
      {
        onRequest: allow("merchants.write"),
        schema: { params: idParam, response: { 200: openingMerchantsSchema } },
      },
      async (request) =>
        files.createMerchants(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/openings/:id/count",
      {
        onRequest: allow("cash.receive"),
        schema: { params: idParam, body: openingCountBody, response: { 200: openingSchema } },
      },
      async (request) =>
        counts.count(actorOf(request), request.params.id, request.body.counted, metaOf(request)),
    );
    app.post(
      "/api/openings/:id/counts/:userId/witness",
      {
        onRequest: allow("couriers.witness"),
        schema: {
          params: openingPersonParams,
          body: openingCountBody,
          response: { 200: openingSchema },
        },
      },
      async (request) =>
        counts.witness(actorOf(request), request.params, request.body.counted, metaOf(request)),
    );
    app.put(
      "/api/openings/:id/counts/:userId/booked",
      {
        onRequest: allow("openings.check"),
        schema: {
          params: openingPersonParams,
          body: openingBookedBody,
          response: { 200: openingSchema },
        },
      },
      async (request) =>
        counts.booked(actorOf(request), request.params, request.body, metaOf(request)),
    );
    app.post(
      "/api/openings/:id/debts",
      {
        onRequest: allow("openings.check"),
        schema: { params: idParam, body: openingDebtBody, response: { 200: openingSchema } },
      },
      async (request) =>
        counts.addDebt(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
    app.delete(
      "/api/openings/:id/debts/:debtId",
      {
        onRequest: allow("openings.check"),
        schema: { params: openingDebtParams, response: { 200: openingSchema } },
      },
      async (request) => counts.removeDebt(actorOf(request), request.params, metaOf(request)),
    );
    app.put(
      "/api/openings/:id/figures",
      {
        onRequest: allow("openings.check"),
        schema: { params: idParam, body: openingFiguresBody, response: { 200: openingSchema } },
      },
      async (request) =>
        office.figures(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
    app.put(
      "/api/openings/:id/gaps",
      {
        onRequest: allow("openings.check"),
        schema: { params: idParam, body: openingGapBody, response: { 200: openingSchema } },
      },
      async (request) =>
        office.explainGap(actorOf(request), request.params.id, request.body, metaOf(request)),
    );
    app.put(
      "/api/openings/:id/calls/:merchantId",
      {
        onRequest: allow("openings.check"),
        schema: {
          params: openingCallParams,
          body: openingCallBody,
          response: { 200: openingSchema },
        },
      },
      async (request) =>
        office.call(actorOf(request), request.params, request.body, metaOf(request)),
    );
    app.post(
      "/api/openings/:id/missing",
      {
        onRequest: allow("openings.approve"),
        schema: { params: idParam, body: openingReasonBody, response: { 200: openingSchema } },
      },
      async (request) =>
        office.acceptMissing(
          actorOf(request),
          request.params.id,
          request.body.reason,
          metaOf(request),
        ),
    );
    app.post(
      "/api/openings/:id/sign",
      {
        onRequest: allow("openings.sign"),
        schema: { params: idParam, body: openingSignBody, response: { 200: openingSchema } },
      },
      async (request) => openings.sign(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/openings/:id/approve",
      {
        onRequest: allow("openings.approve"),
        schema: { params: idParam, response: { 200: openingSchema } },
      },
      async (request) => approval.approve(actorOf(request), request.params.id, metaOf(request)),
    );
    app.post(
      "/api/openings/:id/cancel",
      {
        onRequest: allow("openings.approve"),
        schema: { params: idParam, body: openingReasonBody, response: { 200: openingSchema } },
      },
      async (request) =>
        cancelling.cancel(
          actorOf(request),
          request.params.id,
          request.body.reason,
          metaOf(request),
        ),
    );
  },
};
