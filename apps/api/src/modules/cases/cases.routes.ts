/** القضايا. الفقدان يُفتح من عملية report_missing على الشحنة، وفرق النقد من إقفال المندوب */
import {
  CASE_KIND_LABELS,
  CASE_OUTCOMES,
  type Case,
  caseDecisionBody,
  caseListQuery,
  caseListSchema,
  idParam,
} from "@dahab/shared";
import { type Column, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { CasesService, followCases } from "./cases.service.ts";
import { CashDecisionsService } from "./cash-decisions.ts";

const CASES: Column<Case>[] = [
  { label: "النوع", value: (c) => CASE_KIND_LABELS[c.kind] },
  { label: "رقم الشحنة", kind: "code", value: (c) => c.number },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "كانت بعهدة", value: (c) => c.heldByName },
  { label: "القيمة (د.ع)", kind: "number", value: (c) => c.value ?? UNTIL_COUNTED, total: true },
  { label: "ما كُتب", width: 30, value: (c) => c.note },
  { label: "فتحها", value: (c) => c.openedByName, excelOnly: true },
  { label: "متى", kind: "moment", value: (c) => c.openedAt },
  { label: "النتيجة", value: (c) => (c.outcome ? CASE_OUTCOMES[c.outcome] : "تنتظر") },
];

export const casesModule: Module = {
  name: "cases",
  register(app, { db, events, exporter }) {
    const cases = new CasesService(db);
    const decisions = new CashDecisionsService(db);
    events.onShipment(followCases);

    app.get(
      "/api/cases",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: caseListQuery, response: { 200: caseListSchema } },
      },
      async (request) => cases.list(actorOf(request), request.query),
    );
    app.post(
      "/api/cases/:id/decision",
      {
        onRequest: allow("differences.decide", "cash.receive"),
        schema: { params: idParam, body: caseDecisionBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await decisions.decide(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    exporter.route(app, {
      name: "cases",
      permissions: ["shipments.read"],
      query: caseListQuery.omit({ cursor: true }),
      filters: (query) => [
        ["النوع", query.kind && CASE_KIND_LABELS[query.kind]],
        ["الفرع", named("branch", query.branchId)],
        ["الحالة", query.open === undefined ? undefined : query.open ? "مفتوحة" : "مغلقة"],
      ],
      read: async (actor, query, maxRows) => {
        const { items, nextCursor } = await cases.list(actor, query, maxRows);
        return {
          title: "القضايا",
          sheets: [sheet("القضايا", CASES, items)],
          complete: nextCursor === null,
        };
      },
    });
  },
};
