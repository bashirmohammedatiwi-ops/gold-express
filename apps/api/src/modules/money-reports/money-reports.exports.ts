/** ملفات تقارير المال: أعمدة شاشاتها وأيامها ومكانها. المبلغ المخفي مخفي في الملف أيضاً */
import {
  ACCOUNTS,
  type BoxStatementLine,
  boxStatementQuery,
  ENTRY_KINDS,
  formatDate,
  GOVERNORATES,
  idParam,
  POSITION_ITEMS,
  POSITION_SIDES,
  type Position,
  type PositionAccount,
  PROFIT_DAYS,
  PROFIT_LEVELS,
  PROFIT_PART_CODES,
  PROFIT_PARTS,
  type ProfitLine,
  type ProfitParts,
  type ProfitRow,
  positionAccountsQuery,
  positionQuery,
  profitLinesQuery,
  profitQuery,
  REPORTS,
  type SettlementLine,
  type SettlementRow,
  settlementStatementQuery,
  settlementsQuery,
  TRANSFER_KIND_LABELS,
} from "@dahab/shared";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { Filter } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { periodFilters, reportFile } from "../reports/reports.exports.ts";
import { boxStatement } from "./box-statement.ts";
import { positionAccounts, positionOf } from "./position.ts";
import { profitLinesOf, profitReport } from "./profits.ts";
import { settlementStatement, settlementsReport } from "./settlements.ts";

const amount = <Row>(
  label: string,
  value: (row: Row) => number | null,
  rest: Partial<Column<Row>> = { total: true },
): Column<Row> => ({
  label: `${label} (د.ع)`,
  kind: "number",
  value: (row) => value(row) ?? UNTIL_COUNTED,
  ...rest,
});

const PARTS: Column<ProfitParts>[] = [
  ...PROFIT_PART_CODES.map((part) =>
    amount<ProfitParts>(PROFIT_PARTS[part].label, (row) => row[part]),
  ),
  amount<ProfitParts>("الربح", ({ profit }) => profit),
];
const PROFIT_ROWS = (by: keyof typeof PROFIT_LEVELS): Column<ProfitRow>[] => [
  { label: by === "merchant" ? "التاجر" : PROFIT_LEVELS[by], width: 22, value: (r) => r.name },
  ...PARTS,
  amount("منها نقل", ({ transport }) => transport),
  // للعلم، ولا يدخل في الربح: يدخله حين يُدفع مصروفاً
  amount("كلفة رحلاته على مساراتها", ({ tripCost }) => tripCost),
];
const PROFIT_LINES: Column<ProfitLine>[] = [
  { label: "متى", kind: "moment", value: (r) => r.at },
  { label: "ما حدث", width: 24, value: (r) => ENTRY_KINDS[r.kind] },
  {
    label: "الشحنة",
    kind: "code",
    value: (r) => (r.paper?.kind === "shipment" ? r.paper.id : null),
  },
  ...PARTS,
  { label: "ملاحظة", width: 26, excelOnly: true, value: (r) => r.note },
];

type PositionRow = Position["items"][number];
const POSITION: Column<PositionRow>[] = [
  { label: "", width: 18, value: ({ item }) => POSITION_SIDES[POSITION_ITEMS[item].side] },
  { label: "البند", width: 26, value: ({ item }) => POSITION_ITEMS[item].label },
  amount("المبلغ", (row) => row.amount, {}),
];
const HOLDERS: Column<PositionAccount>[] = [
  { label: "الاسم", width: 26, value: (r) => r.name },
  { label: "الحساب", value: (r) => ACCOUNTS[r.kind].label },
  { label: "الفرع", width: 14, value: (r) => r.branchName },
  amount("المبلغ", (row) => row.amount),
];

const SETTLEMENTS: Column<SettlementRow>[] = [
  { label: "الفرع", value: (r) => r.name },
  { label: "الإقليم", width: 14, value: (r) => r.regionName },
  amount("ورّده إلى الإدارة", (r) => r.remitted),
  amount("وصله من الإدارة", (r) => r.funded),
  amount("في الطريق", (r) => r.onTheWay),
  amount("نقص عند الاستلام", (r) => r.missing),
];
const STATEMENT: Column<SettlementLine>[] = [
  { label: "الرقم", kind: "number", width: 9, value: (r) => r.transferId },
  { label: "النوع", width: 10, value: (r) => TRANSFER_KIND_LABELS[r.kind] },
  { label: "أُرسل", kind: "moment", value: (r) => r.sentAt },
  { label: "أرسله", value: (r) => r.senderName },
  { label: "استُلم", kind: "moment", value: (r) => r.receivedAt },
  { label: "استلمه", value: (r) => r.receiverName },
  amount("الفرع: دخل", (r) => (r.branch ? r.branch.debit : null)),
  amount("الفرع: خرج", (r) => (r.branch ? r.branch.credit : null)),
  amount("الإدارة: دخل", (r) => (r.office ? r.office.debit : null)),
  amount("الإدارة: خرج", (r) => (r.office ? r.office.credit : null)),
  amount("نقص", (r) => r.missing),
  amount("الرصيد", (r) => r.balance, {}),
];

const BOX: Column<BoxStatementLine>[] = [
  { label: "متى", kind: "moment", value: (r) => r.at },
  { label: "الحركة", width: 24, value: (r) => ENTRY_KINDS[r.kind] },
  { label: "مع", value: (r) => r.otherName },
  amount("دخل", (r) => Math.max(r.amount, 0)),
  amount("خرج", (r) => Math.max(-r.amount, 0)),
  amount("بقي", (r) => r.balance, {}),
  { label: "نفذها", value: (r) => r.actorName },
  { label: "ملاحظة", width: 26, excelOnly: true, value: (r) => r.note },
];

const profitPlaces = ({
  office,
  governorate,
}: Pick<z.output<typeof profitQuery>, "office" | "governorate">): Filter[] => [
  ["المكان", office ? "الإدارة العامة وحدها" : undefined],
  ["المحافظة", governorate && GOVERNORATES[governorate]],
  ["الأيام تُحسب", PROFIT_DAYS],
];
const first = { page: 1 } as const;

export function moneyReportExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    ...reportFile("profits"),
    query: profitQuery,
    filters: (query) => [...periodFilters(query), ...profitPlaces(query)],
    read: async (actor, query, maxRows) => {
      const { items, count } = await profitReport(db, actor, { ...query, ...first }, maxRows);
      return {
        title: REPORTS.profits.label,
        sheets: [sheet(PROFIT_LEVELS[query.by], PROFIT_ROWS(query.by), items)],
        complete: count <= items.length,
      };
    },
  });
  exporter.route(app, {
    name: "report-profits-lines",
    permissions: REPORTS.profits.permissions,
    query: profitLinesQuery,
    filters: (query) => [...periodFilters(query), ...profitPlaces(query)],
    read: async (actor, query, maxRows) => {
      const found = await profitLinesOf(db, actor, { ...query, ...first }, maxRows);
      return {
        title: `${REPORTS.profits.label}: ${found.name ?? "كل ما غيّرها"}`,
        sheets: [sheet("الشحنات", PROFIT_LINES, found.items)],
        complete: found.count <= found.items.length,
      };
    },
  });
  exporter.route(app, {
    ...reportFile("position"),
    query: positionQuery,
    filters: ({ day }) => [["آخر يوم", formatDate(day)]],
    read: async (actor, { day }) => {
      const { items, totals, difference } = await positionOf(db, actor, day);
      return {
        title: REPORTS.position.label,
        sheets: [
          sheet("البنود", POSITION, items),
          facts("المجاميع", [
            [`${POSITION_SIDES.ours} (د.ع)`, totals.ours],
            [`${POSITION_SIDES.owed} (د.ع)`, totals.owed],
            [`${POSITION_SIDES.company} (د.ع)`, totals.company],
            ["الفرق بين الطرفين (د.ع)", difference],
          ]),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "report-position-accounts",
    permissions: REPORTS.position.permissions,
    query: positionAccountsQuery,
    filters: ({ day, item }) => [
      ["آخر يوم", formatDate(day)],
      ["البند", POSITION_ITEMS[item].label],
    ],
    read: async (actor, query, maxRows) => {
      const { items, count } = await positionAccounts(db, actor, { ...query, ...first }, maxRows);
      return {
        title: `${REPORTS.position.label}: ${POSITION_ITEMS[query.item].label}`,
        sheets: [sheet("الأسماء", HOLDERS, items)],
        complete: count <= items.length,
      };
    },
  });
  exporter.route(app, {
    ...reportFile("settlements"),
    query: settlementsQuery,
    filters: periodFilters,
    read: async (actor, query) => ({
      title: REPORTS.settlements.label,
      sheets: [sheet("الفروع", SETTLEMENTS, (await settlementsReport(db, actor, query)).items)],
    }),
  });
  exporter.route(app, {
    name: "report-settlements-statement",
    permissions: REPORTS.settlements.permissions,
    query: settlementStatementQuery,
    filters: periodFilters,
    read: async (actor, query) => {
      const found = await settlementStatement(db, actor, query);
      return {
        title: `${REPORTS.settlements.label}: ${found.branchName}`,
        sheets: [
          sheet("الكشف", STATEMENT, found.items),
          facts("الرصيد", [
            ["قبل أول يوم (د.ع)", found.opening ?? UNTIL_COUNTED],
            ["بعد آخر يوم (د.ع)", found.closing ?? UNTIL_COUNTED],
          ]),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "box-statement",
    permissions: ["money.read", "cash.receive"],
    query: boxStatementQuery.safeExtend(idParam.shape),
    filters: (query) => periodFilters(query).slice(0, 1),
    read: async (actor, { id, ...query }, maxRows) => {
      const found = await boxStatement(db, actor, id, { ...query, ...first }, maxRows);
      return {
        title: `كشف صندوق ${found.ownerName}`,
        sheets: [
          sheet("الحركات", BOX, found.items),
          facts("الحساب", [
            ["كان فيه (د.ع)", found.opening],
            ["دخل (د.ع)", found.in],
            ["خرج (د.ع)", found.out],
            ["بقي (د.ع)", found.closing],
          ]),
        ],
        complete: found.count <= found.items.length,
      };
    },
  });
}
