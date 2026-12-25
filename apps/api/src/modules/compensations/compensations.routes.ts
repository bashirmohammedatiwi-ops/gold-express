/** تعويض التجار: ما ينتظر الموافقة أو جواب التاجر، وما دُفع */
import {
  COMPENSATION_BASES,
  COMPENSATION_REASONS,
  COMPENSATION_STATUSES,
  type Compensation,
  compensationBody,
  compensationListQuery,
  compensationListSchema,
  compensationStepBody,
  idParam,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { created, done, type Module, ok } from "../../http/module.ts";
import { OperationsService } from "../shipments/operations.service.ts";
import { listCompensations } from "./compensation-view.ts";
import { CompensationsService } from "./compensations.service.ts";
import { followLoss } from "./follow-loss.ts";

const READERS = ["compensations.propose", "compensations.approve", "money.read"] as const;
const VIEW_LABELS = { waiting: "تنتظر الموافقة", answer: "تنتظر جواب التاجر", done: "انتهت" };

const COLUMNS: Column<Compensation>[] = [
  { label: "رقم الشحنة", kind: "code", value: (c) => c.number },
  { label: "التاجر", width: 20, value: (c) => c.merchantName },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "ما حدث", value: (c) => COMPENSATION_REASONS[c.reason] },
  { label: "أساسه", value: (c) => COMPENSATION_BASES[c.basis], excelOnly: true },
  { label: "المبلغ (د.ع)", kind: "number", value: (c) => c.amount, total: true },
  { label: "دُفع (د.ع)", kind: "number", value: (c) => c.paidAmount, total: true },
  { label: "الحالة", value: (c) => COMPENSATION_STATUSES[c.status] },
  { label: "وافق عليه", value: (c) => c.approvedBy.join("، ") },
  { label: "متى", kind: "moment", value: (c) => c.proposedAt },
];

export const compensationsModule: Module = {
  name: "compensations",
  register(app, { db, events, exporter }) {
    const compensations = new CompensationsService(db, new OperationsService(db, events));
    events.onShipment(followLoss);

    app.get(
      "/api/compensations",
      {
        onRequest: allow(...READERS),
        schema: { querystring: compensationListQuery, response: { 200: compensationListSchema } },
      },
      async (request) => listCompensations(db, actorOf(request), request.query),
    );
    app.post(
      "/api/cases/:id/compensations",
      {
        onRequest: allow("compensations.propose"),
        schema: { params: idParam, body: compensationBody, response: { 201: created } },
      },
      async (request, reply) => {
        const { params, body } = request;
        const id = await compensations.propose(actorOf(request), params.id, body, metaOf(request));
        return reply.status(201).send({ id });
      },
    );
    app.post(
      "/api/compensations/:id/steps",
      {
        onRequest: allow("compensations.propose", "compensations.approve"),
        schema: { params: idParam, body: compensationStepBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await compensations.step(actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    exporter.route(app, {
      name: "compensations",
      permissions: [...READERS],
      query: compensationListQuery.omit({ cursor: true }),
      filters: (query) => [
        ["العرض", VIEW_LABELS[query.view]],
        ["الفرع", named("branch", query.branchId)],
      ],
      read: async (actor, query, maxRows) => {
        const { items, nextCursor } = await listCompensations(db, actor, query, maxRows);
        return {
          title: "تعويضات التجار",
          sheets: [sheet("التعويضات", COLUMNS, items)],
          complete: nextCursor === null,
        };
      },
    });
  },
};
