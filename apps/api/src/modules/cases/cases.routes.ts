/** القضايا. الآن الفقدان وحده، ويُفتح من عملية report_missing على الشحنة */
import { CASE_OUTCOMES, type Case, caseListQuery, caseListSchema } from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { CasesService, followCases } from "./cases.service.ts";

const CASES: Column<Case>[] = [
  { label: "رقم الشحنة", kind: "code", value: (c) => c.number },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "كانت بعهدة", value: (c) => c.heldByName },
  { label: "القيمة (د.ع)", kind: "number", value: (c) => c.value, total: true },
  { label: "ما كُتب", width: 30, value: (c) => c.note },
  { label: "فتحها", value: (c) => c.openedByName, excelOnly: true },
  { label: "متى", kind: "moment", value: (c) => c.openedAt },
  { label: "النتيجة", value: (c) => (c.outcome ? CASE_OUTCOMES[c.outcome] : "يجري البحث") },
];

export const casesModule: Module = {
  name: "cases",
  register(app, { db, events, exporter }) {
    const cases = new CasesService(db);
    events.onShipment(followCases);

    app.get(
      "/api/cases",
      {
        onRequest: allow("shipments.read"),
        schema: { querystring: caseListQuery, response: { 200: caseListSchema } },
      },
      async (request) => cases.list(actorOf(request), request.query),
    );
    exporter.route(app, {
      name: "cases",
      permissions: ["shipments.read"],
      query: caseListQuery.omit({ cursor: true }),
      filters: (query) => [
        ["الفرع", named("branch", query.branchId)],
        ["الحالة", query.open === undefined ? undefined : query.open ? "مفتوحة" : "مغلقة"],
      ],
      read: async (actor, query, maxRows) => {
        const { items, nextCursor } = await cases.list(actor, query, maxRows);
        return {
          title: "قضايا الفقدان",
          sheets: [sheet("القضايا", CASES, items)],
          complete: nextCursor === null,
        };
      },
    });
  },
};
