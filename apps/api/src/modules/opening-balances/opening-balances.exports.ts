/** ملفات ما بعد النقل: كشوف التجار وأجوبتهم، وكل ما صُحح أو أُضيف ومن وافق عليه */
import {
  OPENING_CALL_LABELS,
  OPENING_MOVE_KINDS,
  OPENING_MOVE_STATUS_LABELS,
  type OpeningMove,
  type OpeningStatement,
  openingMovesQuery,
  openingStatementsQuery,
  type Permission,
  STATEMENT_VIEW_LABELS,
  WAS_PAID,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { OpeningMoves } from "./moves.service.ts";
import type { OpeningStatements } from "./statements.service.ts";

const ANSWERS = { agreed: "وافق", objected: "اعترض" } as const;

const STATEMENTS: Column<OpeningStatement>[] = [
  { label: "التاجر", value: (s) => s.merchantName },
  { label: "رصيده القديم (د.ع)", kind: "number", value: (s) => s.balance, total: true },
  { label: "ما قاله ليلة النقل", value: ({ call }) => call && OPENING_CALL_LABELS[call.result] },
  { label: "تأكدت منه الإدارة", value: (s) => s.confirmedByName ?? "لا" },
  { label: "جوابه", value: (s) => (s.answer ? ANSWERS[s.answer] : "لم يجب") },
  { label: "متى", kind: "moment", value: (s) => s.answeredAt },
  { label: "من أجاب", value: (s) => s.answeredByName },
  { label: "رقم الورقة", value: (s) => s.paper },
];

const MOVES: Column<OpeningMove>[] = [
  { label: "متى", kind: "moment", value: (m) => m.at },
  { label: "ماذا", value: (m) => OPENING_MOVE_KINDS[m.kind] },
  { label: "الفرع", value: (m) => m.branchName ?? "الإدارة العامة" },
  { label: "التاجر", value: (m) => m.merchantName },
  { label: "المبلغ (د.ع)", kind: "number", value: (m) => m.amount },
  { label: "الرقم القديم", kind: "code", value: (m) => m.oldNumber },
  {
    label: "مبلغ الشحنة (د.ع)",
    kind: "number",
    value: (m) => m.shipment?.cash ?? null,
    excelOnly: true,
  },
  {
    label: "هل دُفع ثمنها",
    value: ({ shipment }) => shipment && WAS_PAID[shipment.wasPaid],
    excelOnly: true,
  },
  { label: "أين النقد", value: (m) => m.cashPlace, excelOnly: true },
  { label: "السبب", width: 30, value: (m) => m.reason },
  { label: "رقم الورقة", value: (m) => m.paper, excelOnly: true },
  { label: "حضّره", value: (m) => m.preparedByName },
  { label: "وافق مدير الفرع", value: (m) => m.branchByName, excelOnly: true },
  { label: "وافقت الإدارة", value: (m) => m.officeByName },
  { label: "وافق التاجر", value: (m) => m.merchantByName, excelOnly: true },
  { label: "الحالة", value: (m) => OPENING_MOVE_STATUS_LABELS[m.status] },
  { label: "سبب الرفض", value: (m) => m.refuseReason, excelOnly: true },
];

export function openingBalanceExports(
  app: App,
  exporter: Exporter,
  { statements, moves }: { statements: OpeningStatements; moves: OpeningMoves },
  sees: [Permission, ...Permission[]],
): void {
  exporter.route(app, {
    name: "opening-statements",
    permissions: sees,
    query: openingStatementsQuery.omit({ cursor: true }),
    filters: ({ view }) => [["المعروض", view && STATEMENT_VIEW_LABELS[view]]],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await statements.list(actor, query, maxRows);
      return {
        ...{ title: "كشوف الأرصدة القديمة", complete: nextCursor === null },
        sheets: [sheet("التجار", STATEMENTS, items)],
      };
    },
  });
  exporter.route(app, {
    name: "opening-moves",
    permissions: sees,
    query: openingMovesQuery.omit({ cursor: true }),
    filters: ({ branchId, status }) => [
      ["الفرع", named("branch", branchId)],
      ["الحالة", status && OPENING_MOVE_STATUS_LABELS[status]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await moves.list(actor, query, maxRows);
      return {
        ...{ title: "ما صُحح بعد النقل", complete: nextCursor === null },
        sheets: [sheet("التصحيحات", MOVES, items)],
      };
    },
  });
}
