/** ملفات المسح: الأعمال، وعمل واحد بمسحاته وما نقص منه */
import {
  formatDate,
  formatDateTime,
  formatShare,
  idParam,
  MIN_SCAN_REFUSALS,
  type MissingItem,
  normalizeCode,
  outcomeOf,
  SCAN_KIND_LABELS,
  SCAN_OUTCOME_LABELS,
  SCAN_OUTCOMES,
  type Scan,
  type ScanRefusals,
  type ScanRow,
  type ScanSessionRow,
  scanFiltersQuery,
  scanReasonLabel,
  scanRefusalsQuery,
  scanSessionListQuery,
  scanSuccess,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { type Filter, named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { ScansService } from "./scans.service.ts";

const SESSIONS: Column<ScanSessionRow>[] = [
  { label: "العمل", value: (s) => SCAN_KIND_LABELS[s.kind] },
  { label: "الفرع", width: 14, value: (s) => s.branchName },
  { label: "لمن", value: (s) => s.subject },
  { label: "بدأه", value: (s) => s.openedByName },
  { label: "بدأ في", kind: "moment", value: (s) => s.openedAt },
  { label: "انتهى في", kind: "moment", value: (s) => s.closedAt },
  { label: "شحنات مقبولة", kind: "number", value: (s) => s.scanned, total: true },
  {
    label: "غير مقبولة بما فيها التكرار والأسئلة",
    width: 28,
    kind: "number",
    value: (s) => s.refused,
    total: true,
  },
];
const resultOf = ({ reason }: Scan): string => SCAN_OUTCOME_LABELS[outcomeOf(reason)];
const SCANS: Column<Scan>[] = [
  { label: "الرقم", kind: "code", value: (s) => s.code },
  { label: "الوقت", kind: "moment", value: (s) => s.at },
  { label: "النتيجة", width: 12, value: resultOf },
  { label: "التفصيل", width: 28, value: (s) => s.message },
  { label: "مكانها", value: (s) => s.place?.name ?? null },
];
const LOG: Column<ScanRow>[] = [
  { label: "الوقت", kind: "moment", value: (s) => s.at },
  { label: "الرقم", kind: "code", value: (s) => s.code },
  { label: "العمل", value: (s) => SCAN_KIND_LABELS[s.kind] },
  { label: "مع من أو إلى أين", value: (s) => s.subject, excelOnly: true },
  { label: "من مسح", value: (s) => s.actorName },
  { label: "النتيجة", width: 12, value: resultOf },
  { label: "السبب", width: 26, value: (s) => s.reason && scanReasonLabel(s.reason) },
  { label: "كُتب باليد لأن", value: (s) => s.typedReason, excelOnly: true },
];
const REASONS: Column<ScanRefusals["reasons"][number]>[] = [
  { label: "سبب الرفض", width: 44, value: ({ reason }) => scanReasonLabel(reason) },
  { label: "المسحات", kind: "number", value: ({ count }) => count, total: true },
];
const RECURRING: Column<ScanRefusals["recurring"][number]>[] = [
  { label: "الرمز الممسوح", kind: "code", value: (s) => s.code },
  { label: "مرات الرفض", kind: "number", value: (s) => s.count, total: true },
  { label: "آخر رفض", kind: "moment", value: (s) => s.lastAt },
];
const daysOf = ({ from, to }: { from: string; to: string }): Filter[] => [
  ["من يوم", formatDate(from)],
  ["إلى يوم", formatDate(to)],
];
const WAITING: Column<MissingItem>[] = [
  { label: "رقم الشحنة", kind: "code", value: (s) => s.number },
  { label: "الزبون", value: (s) => s.recipientName },
  { label: "المنطقة", value: (s) => s.areaName },
  { label: "التاجر", value: (s) => s.merchantName },
  { label: "المبلغ (د.ع)", kind: "number", value: (s) => s.codAmount, total: true },
];

export function scanExports(app: App, exporter: Exporter, scans: ScansService): void {
  exporter.route(app, {
    name: "scan-sessions",
    permissions: ["branches.read", "shipments.store", "couriers.witness"],
    query: scanSessionListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ["العمل", query.kind && SCAN_KIND_LABELS[query.kind]],
      ["الحالة", query.open === undefined ? undefined : query.open ? "مفتوح" : "منتهٍ"],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await scans.list(actor, query, maxRows);
      return {
        title: "سجل فحص الباركود",
        sheets: [sheet("الأعمال", SESSIONS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "scans",
    permissions: ["branches.read", "shipments.store", "couriers.witness"],
    query: scanFiltersQuery,
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ...daysOf(query),
      ["النتيجة", query.outcome && SCAN_OUTCOME_LABELS[query.outcome]],
      ["الرمز", query.code && normalizeCode(query.code)],
      ["السبب", query.reason && scanReasonLabel(query.reason)],
      ["عمل المسح", query.sessionId ? String(query.sessionId) : undefined],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await scans.log(actor, query, maxRows);
      return {
        title: "مسحات الفرع",
        sheets: [sheet("المسحات", LOG, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "scan-refusals",
    permissions: ["branches.read", "shipments.store", "couriers.witness"],
    query: scanRefusalsQuery.omit({ codePage: true }),
    filters: (query) => [["الفرع", named("branch", query.branchId)], ...daysOf(query)],
    read: async (actor, query, maxRows) => {
      const { outcomes, reasons, recurring, hasMoreCodes } = await scans.refusals(
        actor,
        query,
        maxRows,
      );
      const success = scanSuccess(outcomes);
      return {
        title: "أسباب رفض المسح",
        complete: !hasMoreCodes,
        sheets: [
          facts("الخلاصة", [
            ["نسبة النجاح", success === null ? "لا مسح في هذه الأيام" : formatShare(success)],
            ...SCAN_OUTCOMES.map(
              (outcome) => [SCAN_OUTCOME_LABELS[outcome], outcomes[outcome]] as const,
            ),
          ]),
          sheet("الأسباب", REASONS, reasons),
          sheet(`رُفضت ${MIN_SCAN_REFUSALS} مرات أو أكثر`, RECURRING, recurring),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "scan-session",
    kind: "document",
    permissions: ["branches.read", "shipments.store", "couriers.witness"],
    query: idParam,
    read: async (actor, { id }, maxRows) => {
      const session = await scans.get(actor, id, maxRows);
      const { counters } = session;
      return {
        title: `${SCAN_KIND_LABELS[session.kind]} رقم ${id}`,
        stamp: session.closedAt === null ? "مسودة" : null,
        sheets: [
          facts("الملخص", [
            ["الفرع", session.branchName],
            ["لمن", session.subject],
            ["بدأه", session.openedByName],
            ["بدأ في", formatDateTime(session.openedAt)],
            ["انتهى في", session.closedAt && formatDateTime(session.closedAt)],
            ["المنتظر", counters.expected],
            ["مُسح منه", counters.scanned],
            ["لم يُمسح", counters.missing],
            ["لا يخص هذا العمل", counters.extra],
          ]),
          sheet("المسحات", SCANS, session.scans),
          sheet("لم يُمسح", WAITING, await scans.waiting(actor, id, maxRows)),
        ],
      };
    },
  });
}
