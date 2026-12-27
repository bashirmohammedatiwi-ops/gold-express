/** ملفات المسح: الأعمال، وعمل واحد بمسحاته وما نقص منه */
import {
  formatDateTime,
  idParam,
  isQuestion,
  type MissingItem,
  SCAN_KIND_LABELS,
  type Scan,
  type ScanSessionRow,
  scanSessionListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { ScansService } from "./scans.service.ts";

const SESSIONS: Column<ScanSessionRow>[] = [
  { label: "العمل", value: (s) => SCAN_KIND_LABELS[s.kind] },
  { label: "الفرع", width: 14, value: (s) => s.branchName },
  { label: "لمن", value: (s) => s.subject },
  { label: "بدأه", value: (s) => s.openedByName },
  { label: "بدأ في", kind: "moment", value: (s) => s.openedAt },
  { label: "انتهى في", kind: "moment", value: (s) => s.closedAt },
  { label: "قُبلت", kind: "number", value: (s) => s.scanned, total: true },
  { label: "رُفضت", kind: "number", value: (s) => s.refused, total: true },
];
const resultOf = ({ ok, reason }: Scan): string =>
  ok ? "قُبلت" : isQuestion(reason) ? "سُئل عنها" : "رُفضت";
const SCANS: Column<Scan>[] = [
  { label: "الرقم", kind: "code", value: (s) => s.code },
  { label: "الوقت", kind: "moment", value: (s) => s.at },
  { label: "النتيجة", width: 12, value: resultOf },
  { label: "التفصيل", width: 28, value: (s) => s.message },
  { label: "مكانها", value: (s) => s.place?.name ?? null },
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
        title: "أعمال المسح",
        sheets: [sheet("الأعمال", SESSIONS, items)],
        complete: nextCursor === null,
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
