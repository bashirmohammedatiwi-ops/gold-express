/** ملفات القضايا: القائمة، وملف قضية واحدة بكل ما حدث فيها */
import {
  CASE_EVENTS,
  CASE_KIND_LABELS,
  CASE_OUTCOMES,
  CASE_STAGES,
  CASE_VIEWS,
  type Case,
  type CaseEvent,
  COMPENSATION_BASES,
  COMPENSATION_REASONS,
  COMPENSATION_STATUSES,
  type Compensation,
  caseListQuery,
  formatDateTime,
  idParam,
} from "@dahab/shared";
import { type Column, facts, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { CaseViewService } from "./case-view.service.ts";

const CASES: Column<Case>[] = [
  { label: "النوع", value: (c) => CASE_KIND_LABELS[c.kind] },
  { label: "رقم الشحنة", kind: "code", value: (c) => c.number },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "كانت بعهدة", value: (c) => c.heldByName },
  { label: "التاجر", value: (c) => c.merchantName },
  { label: "صاحبها الآن", value: (c) => c.ownerName },
  { label: "موعدها", kind: "moment", value: (c) => c.dueAt },
  { label: "القيمة (د.ع)", kind: "number", value: (c) => c.value ?? UNTIL_COUNTED, total: true },
  { label: "ما كُتب", width: 30, value: (c) => c.note },
  { label: "فتحها", value: (c) => c.openedByName, excelOnly: true },
  { label: "متى", kind: "moment", value: (c) => c.openedAt },
  { label: "النتيجة", value: (c) => (c.outcome ? CASE_OUTCOMES[c.outcome] : CASE_STAGES[c.stage]) },
];

const EVENTS: Column<CaseEvent>[] = [
  { label: "متى", kind: "moment", value: (e) => e.at },
  { label: "ماذا", value: (e) => CASE_EVENTS[e.kind] },
  { label: "من", value: (e) => e.actorName ?? "النظام" },
  { label: "ما كُتب", width: 40, value: (e) => e.note },
];

const CLAIMS: Column<Compensation>[] = [
  { label: "ما حدث", value: (c) => COMPENSATION_REASONS[c.reason] },
  { label: "أساسه", value: (c) => COMPENSATION_BASES[c.basis] },
  { label: "المبلغ (د.ع)", kind: "number", value: (c) => c.amount },
  { label: "دُفع (د.ع)", kind: "number", value: (c) => c.paidAmount },
  { label: "الحالة", value: (c) => COMPENSATION_STATUSES[c.status] },
  { label: "وافق عليه", value: (c) => c.approvedBy.join("، ") },
];

export function caseExports(app: App, exporter: Exporter, cases: CaseViewService): void {
  exporter.route(app, {
    name: "cases",
    permissions: ["shipments.read"],
    query: caseListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", query.view && CASE_VIEWS[query.view]],
      ["تجاوزت مهلتها", query.late ? "نعم" : undefined],
      ["رقم الشحنة", query.number],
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
  exporter.route(app, {
    name: "case",
    kind: "document",
    permissions: ["shipments.read"],
    query: idParam,
    read: async (actor, { id }) => {
      const file = await cases.get(actor, id);
      return {
        title: `القضية ${id}`,
        sheets: [
          facts("القضية", [
            ["النوع", CASE_KIND_LABELS[file.kind]],
            ["الحالة", file.outcome ? CASE_OUTCOMES[file.outcome] : CASE_STAGES[file.stage]],
            ["الشحنة", file.number],
            ["التاجر", file.merchantName],
            ["الفرع", file.branchName],
            ["تخص", file.heldByName],
            ["القيمة (د.ع)", file.value ?? UNTIL_COUNTED],
            ["صاحبها", file.ownerName],
            ["فُتحت", formatDateTime(file.openedAt)],
            ["فتحها", file.openedByName ?? "النظام"],
            ["أُغلقت", file.closedAt && formatDateTime(file.closedAt)],
            ["القرار", file.decisionNote],
          ]),
          ...(file.compensations.length > 0 ? [sheet("التعويض", CLAIMS, file.compensations)] : []),
          sheet("ما حدث", EVENTS, file.events),
        ],
      };
    },
  });
}
