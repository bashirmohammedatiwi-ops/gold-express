/** ملفات المطابقة: المطابقات، والواحدة بفروقها، وكشفنا لفترة بأسماء الأعمدة التي نقرؤها */
import {
  counted,
  formatDate,
  formatDateTime,
  idParam,
  OUR_WORDS,
  type OurStatementRow,
  ourStatementQuery,
  RECONCILE_COVERS,
  RECONCILE_FIELDS,
  RECONCILE_VIEWS,
  type ReconcileRow,
  type ReconcileWords,
  type Reconciliation,
  type ReconciliationFile,
  reconcileRowsQuery,
  SIDE_STATES,
  STATEMENT_FIELDS,
  whyDiffers,
} from "@dahab/shared";
import type { Content } from "../../../exports/definition.ts";
import { type Column, facts, sheet } from "../../../exports/document.ts";
import type { Exporter } from "../../../exports/exporter.ts";
import { named } from "../../../exports/filters.ts";
import type { App } from "../../../http/module.ts";
import { SEES_ACCOUNT } from "../carrier-rights.ts";
import type { Reconciliations } from "./reconciliation.service.ts";

const listFor = (words: ReconcileWords): Column<Reconciliation>[] => [
  { label: "الرقم", kind: "number", value: ({ id }) => id },
  { label: "من يوم", value: ({ from }) => from },
  { label: "إلى يوم", value: ({ to }) => to },
  { label: "المصدر", value: ({ source }) => words.sources[source] },
  { label: "متطابقة", kind: "number", total: true, value: ({ matched }) => matched },
  { label: "مختلفة", kind: "number", total: true, value: ({ different }) => different },
  {
    ...{ label: words.outcomes.missing_here, kind: "number", total: true },
    value: ({ missingHere }) => missingHere,
  },
  {
    ...{ label: words.outcomes.missing_there, kind: "number", total: true },
    value: ({ missingThere }) => missingThere,
  },
  { label: "تنتظر المتابعة", kind: "number", total: true, value: ({ waiting }) => waiting },
  { label: "طابقها", value: ({ byName }) => byName },
  { label: "وقتها", kind: "moment", value: ({ at }) => at },
];
const rowsFor = (words: ReconcileWords): Column<ReconcileRow>[] => [
  { label: "الشحنة", kind: "code", value: ({ number }) => number },
  { label: "رقمها عند الشركة", kind: "code", value: ({ theirNumber }) => theirNumber },
  { label: "النتيجة", value: ({ outcome }) => words.outcomes[outcome] },
  {
    label: "ما اختلف",
    value: ({ differs }) => differs.map((field) => RECONCILE_FIELDS[field]).join("، ") || null,
  },
  {
    ...{ label: "السبب", width: 34 },
    value: ({ reasons }) => reasons.map(words.why).join("، ") || null,
  },
  { label: "حالها عندنا", value: ({ ours }) => ours && SIDE_STATES[ours.state] },
  { label: `حالها ${words.there}`, value: ({ theirs }) => theirs?.state ?? null },
  {
    label: "المبلغ عندنا (د.ع)",
    kind: "number",
    total: true,
    value: ({ ours }) => ours?.cash ?? null,
  },
  {
    ...{ label: `المبلغ ${words.there} (د.ع)`, kind: "number", total: true },
    value: ({ theirs }) => theirs?.cash ?? null,
  },
  {
    label: "الأجرة عندنا (د.ع)",
    kind: "number",
    total: true,
    value: ({ ours }) => ours?.fee ?? null,
  },
  {
    ...{ label: `الأجرة ${words.there} (د.ع)`, kind: "number", total: true },
    value: ({ theirs }) => theirs?.fee ?? null,
  },
  {
    label: "المتابعة",
    value: ({ outcome, step }) => (outcome === "matched" ? null : words.steps[step]),
  },
  { label: "ملاحظتنا", width: 28, value: ({ note }) => note, excelOnly: true },
  { label: "جواب الشركة", width: 28, value: ({ answer }) => answer, excelOnly: true },
];
/** بأسماء الأعمدة التي نقرؤها، فما تصححه الشركة فيه يُرفع كما هو */
const STATEMENT: Column<OurStatementRow>[] = [
  { label: STATEMENT_FIELDS.number, kind: "code", value: ({ number }) => number },
  { label: STATEMENT_FIELDS.theirNumber, kind: "code", value: ({ theirNumber }) => theirNumber },
  { label: STATEMENT_FIELDS.state, value: ({ state }) => SIDE_STATES[state] },
  { label: STATEMENT_FIELDS.cash, kind: "number", total: true, value: ({ cash }) => cash },
  { label: STATEMENT_FIELDS.fee, kind: "number", total: true, value: ({ fee }) => fee },
  { label: STATEMENT_FIELDS.day, value: ({ day }) => day },
];

export const reconciliationsContent = (
  items: Reconciliation[],
  complete: boolean,
  words = OUR_WORDS,
): Content => ({
  title: "مطابقات شركة توصيل",
  sheets: [sheet("المطابقات", listFor(words), items)],
  complete,
});
export const statementContent = (
  carrierName: string,
  { from, to }: { from: string; to: string },
  items: OurStatementRow[],
): Content => ({
  title: `كشف ${carrierName} من ${formatDate(from)} إلى ${formatDate(to)}`,
  sheets: [sheet("الشحنات", STATEMENT, items)],
  complete: true,
});
export const reconciliationContent = (
  one: ReconciliationFile,
  { items, nextCursor }: { items: ReconcileRow[]; nextCursor: number | null },
  words = OUR_WORDS,
): Content => ({
  title: `مطابقة ${one.carrierName} رقم ${one.id}`,
  sheets: [
    facts("النتيجة", [
      ["الفترة", `من ${formatDate(one.from)} إلى ${formatDate(one.to)}`],
      ["الكشف", one.fileName ?? words.sources[one.source]],
      ["ماذا يحمل", words.covers[one.covers].label],
      ["طابقها", `${one.byName}، ${formatDateTime(one.at)}`],
      ["متطابقة", one.matched],
      ["مختلفة", one.different],
      [words.outcomes.missing_here, one.missingHere],
      [words.outcomes.missing_there, one.missingThere],
      ["تنتظر المتابعة", one.waiting],
      ["المقبوض عندنا (د.ع)", one.ours.cash],
      [`المقبوض ${words.there} (د.ع)`, one.theirs.cash],
      ["الأجرة عندنا (د.ع)", one.ours.fee],
      [`الأجرة ${words.there} (د.ع)`, one.theirs.fee],
      ...one.reasons.map(
        ({ reason, rows }) => [words.why(reason), counted(rows, "shipment")] as const,
      ),
    ]),
    sheet("الشحنات", rowsFor(words), items),
  ],
  complete: nextCursor === null,
});

export function reconciliationExports(
  app: App,
  exporter: Exporter,
  service: Reconciliations,
): void {
  exporter.route(app, {
    ...{ name: "carrier-reconciliations", permissions: SEES_ACCOUNT, query: idParam },
    filters: ({ id }) => [["الشركة", named("merchant", id)]],
    read: async (actor, { id }, maxRows) => {
      const { items, nextCursor } = await service.list(actor, id, undefined, maxRows);
      return reconciliationsContent(items, nextCursor === null);
    },
  });
  exporter.route(app, {
    ...{ name: "carrier-reconciliation", permissions: SEES_ACCOUNT },
    query: reconcileRowsQuery.omit({ cursor: true }).extend(idParam.shape),
    filters: ({ view, reason, search }) => [
      ["الشحنات", RECONCILE_VIEWS[view]],
      ["السبب", reason && whyDiffers(reason)],
      ["البحث", search],
    ],
    read: async (actor, { id, ...query }, maxRows) =>
      reconciliationContent(
        await service.file(actor, id),
        await service.rows(actor, id, query, maxRows),
      ),
  });
  exporter.route(app, {
    ...{ name: "carrier-statement", permissions: SEES_ACCOUNT },
    query: ourStatementQuery.extend(idParam.shape),
    filters: ({ id, covers }) => [
      ["الشركة", named("merchant", id)],
      ["ماذا يحمل", RECONCILE_COVERS[covers].label],
    ],
    read: async (actor, { id, ...period }) => {
      const { carrierName, items } = await service.statement(actor, id, period);
      return statementContent(carrierName, period, items);
    },
  });
}
