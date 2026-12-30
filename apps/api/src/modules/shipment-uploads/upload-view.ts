/** الملف كما يراه من رفعه: ما الجاهز فيه، وما المرفوض وسببه. وسجل ملفات الفرع */
import {
  looksInThousands,
  NEEDED_COLUMNS,
  type StaffUpload,
  UPLOAD_FIELD_CODES,
  UPLOAD_FIELDS,
  type UploadColumns,
  type UploadIssue,
  type UploadLine,
  type UploadLineState,
  type UploadLines,
  type UploadLog,
  uploadCell,
  type uploadLinesQuery,
  type uploadLogQuery,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  merchantMembers,
  merchants,
  shipmentUploadRows,
  shipmentUploads,
  stores,
} from "../../db/schema/index.ts";
import type { UploadCounts, UploadedFields } from "../../db/schema/shipment-uploads.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { NOT_SERVED } from "../areas/open-areas.ts";
import type { Uploader } from "./uploader.ts";

export type Uploaded = typeof shipmentUploads.$inferSelect;

/** ما يُعرض على الشاشة من المرفوض. والباقي في الملف الذي ينزل */
const SHOWN = 100;
/** ما يكفي ليعرف أننا فهمنا ملفه كما كتبه */
const READY_SHOWN = 10;

const IS_VALID = and(isNull(shipmentUploadRows.problem), isNotNull(shipmentUploadRows.fields));
/** صحيح ولم تُنشأ شحنته بعد */
export const IS_WAITING = and(IS_VALID, isNull(shipmentUploadRows.number));
const countIf = (condition: SQL | undefined) =>
  sql<number>`count(*) filter (where ${condition})::int`;

/** بغيرها لا يُقرأ سطر */
export const missingIn = (columns: UploadColumns) =>
  NEEDED_COLUMNS.filter((field) => columns[field] === undefined);

/** أسطره ما زالت محفوظة */
export const IS_KEPT = isNull(shipmentUploads.counts);

/** لا يجد غير ملفاته، وما لم تُحذف أسطره */
export async function findUpload(
  tx: Tx,
  { isHis }: Pick<Uploader, "isHis">,
  id: number,
  lock?: "update" | "share",
): Promise<Uploaded> {
  const query = tx
    .select()
    .from(shipmentUploads)
    .where(and(eq(shipmentUploads.id, id), isHis, IS_KEPT));
  const [upload] = await (lock ? query.for(lock) : query);
  if (!upload) throw notFound("الملف");
  return upload;
}

const { doubt, number, problem } = shipmentUploadRows;
const COUNTS = {
  rows: sql<number>`count(*)::int`,
  ready: countIf(and(IS_WAITING, isNull(doubt))),
  doubtful: countIf(and(IS_WAITING, isNotNull(doubt))),
  refused: countIf(isNotNull(problem)),
  created: countIf(isNotNull(number)),
};
export const countsOf = async (tx: Tx, id: number): Promise<UploadCounts> =>
  onlyRow(
    await tx.select(COUNTS).from(shipmentUploadRows).where(eq(shipmentUploadRows.uploadId, id)),
  );

const SUMMARY = {
  id: shipmentUploads.id,
  name: shipmentUploads.name,
  merchantId: shipmentUploads.merchantId,
  merchantName: merchants.name,
  storeId: shipmentUploads.storeId,
  storeName: stores.name,
  byName: sql<string>`coalesce(${merchantMembers.fullName}, ${shipmentUploads.userName})`,
  createdAt: shipmentUploads.createdAt,
};

/** where على الملفات نفسها، والقاعدة تحجب ما ليس له */
export async function summaries(tx: Tx, where: SQL | undefined) {
  const found = await tx
    .select({ ...SUMMARY, ...COUNTS })
    .from(shipmentUploads)
    .innerJoin(merchants, eq(merchants.id, shipmentUploads.merchantId))
    .innerJoin(shipmentUploadRows, eq(shipmentUploadRows.uploadId, shipmentUploads.id))
    .leftJoin(merchantMembers, eq(merchantMembers.id, shipmentUploads.memberId))
    .leftJoin(stores, eq(stores.id, shipmentUploads.storeId))
    .where(where)
    .groupBy(shipmentUploads.id, merchants.name, stores.name, merchantMembers.fullName)
    .orderBy(desc(shipmentUploads.id))
    .limit(50);
  return found.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

/** كل ملف رُفع لشحنات الفرع، ولو من تطبيق التاجر. الأعداد وحدها */
export async function uploadLog(
  tx: Tx,
  actor: Actor,
  { branchId, merchantId, cursor }: z.output<typeof uploadLogQuery>,
  size = PAGE,
): Promise<UploadLog> {
  const files = await tx
    .select({
      ...SUMMARY,
      branchName: branchNameOf(shipmentUploads.branchId),
      userId: shipmentUploads.userId,
      counts: shipmentUploads.counts,
    })
    .from(shipmentUploads)
    .innerJoin(merchants, eq(merchants.id, shipmentUploads.merchantId))
    .leftJoin(merchantMembers, eq(merchantMembers.id, shipmentUploads.memberId))
    .leftJoin(stores, eq(stores.id, shipmentUploads.storeId))
    .where(
      and(
        inBranches(actor, shipmentUploads.branchId),
        branchId ? eq(shipmentUploads.branchId, branchId) : undefined,
        merchantId ? eq(shipmentUploads.merchantId, merchantId) : undefined,
        cursor ? lt(shipmentUploads.id, cursor) : undefined,
      ),
    )
    .orderBy(desc(shipmentUploads.id))
    .limit(size + 1);
  const page = pageOf(files, ({ id }) => id, size);
  const live = await liveCounts(
    tx,
    page.items.flatMap(({ id, counts }) => (counts ? [] : [id])),
  );
  return {
    ...page,
    items: page.items.map(({ userId, counts, createdAt, ...file }) => ({
      ...file,
      ...(counts ?? live.get(file.id) ?? NOTHING),
      createdAt: createdAt.toISOString(),
      isByMerchant: userId === null,
      mayOpen: userId !== null && counts === null,
    })),
  };
}
const NOTHING: UploadCounts = { rows: 0, ready: 0, doubtful: 0, refused: 0, created: 0 };

async function liveCounts(tx: Tx, ids: number[]): Promise<Map<number, UploadCounts>> {
  if (ids.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select({ id: shipmentUploadRows.uploadId, ...COUNTS })
      .from(shipmentUploadRows)
      .where(inArray(shipmentUploadRows.uploadId, ids))
      .groupBy(shipmentUploadRows.uploadId),
  );
  return new Map(rows.map(({ id, ...counts }) => [id, counts]));
}

/** الأخطاء محفوظة كنصوص. نص غير معروف يبقى ظاهراً ضمن «أخرى» دون تغيير حكم السطر. */
function issueOf(message: string): UploadIssue {
  if (message.startsWith("لا نعرف محافظة")) return "province";
  if (message.startsWith("اكتب قيمة البضاعة")) return "value";
  if (message === NOT_SERVED) return "area";
  const field = UPLOAD_FIELD_CODES.find((key) => message.startsWith(UPLOAD_FIELDS[key]));
  if (field) return field;
  return message.endsWith("اكتب المبلغ كاملاً") ? "amount" : "other";
}

function issuesOf(rows: readonly { problem: string | null }[]): StaffUpload["issues"] {
  const counts = new Map<UploadIssue, number>();
  for (const { problem } of rows) {
    if (!problem) continue;
    const field = issueOf(problem);
    counts.set(field, (counts.get(field) ?? 0) + 1);
  }
  return Array.from(counts, ([field, count]) => ({ field, count })).sort(
    (a, b) => b.count - a.count,
  );
}

export async function viewUpload(
  tx: Tx,
  by: Pick<Uploader, "isHis">,
  id: number,
): Promise<StaffUpload> {
  const { columns, headers, inThousands } = await findUpload(tx, by, id);
  const [summary] = await summaries(tx, eq(shipmentUploads.id, id));
  if (!summary) throw notFound("الملف");
  const rows = await tx
    .select()
    .from(shipmentUploadRows)
    .where(eq(shipmentUploadRows.uploadId, id))
    .orderBy(asc(shipmentUploadRows.line));
  const known = UPLOAD_FIELD_CODES.flatMap((field) => {
    const column = columns[field];
    return column === undefined ? [] : [{ field, column }];
  });
  const shown = (kind: "problem" | "doubt") =>
    rows
      .flatMap(({ line, cells, fixes, number, ...row }) => {
        const text = kind === "doubt" && (number || row.problem) ? null : row[kind];
        if (text === null) return [];
        const written = (field: "name" | "phone") =>
          uploadCell(cells, columns, fixes, field) || null;
        const values = known.map(({ field }) => ({
          field,
          text: uploadCell(cells, columns, fixes, field),
        }));
        return [{ line, name: written("name"), phone: written("phone"), text, values }];
      })
      .slice(0, SHOWN);
  const ready = rows.flatMap(({ line, fields, problem, doubt, number }) =>
    fields && problem === null && doubt === null && number === null ? [{ line, ...fields }] : [],
  );
  const areaNames = await namesOfAreas(tx, ready.slice(0, READY_SHOWN));
  return {
    ...summary,
    headers,
    columns: known,
    missing: missingIn(columns),
    inThousands,
    asksThousands: looksInThousands(rows, columns),
    withoutArea: rows.filter(({ fields, problem }) => !problem && fields?.areaId === null).length,
    readyAmount: ready.reduce((sum, { codAmount }) => sum + codAmount, 0),
    readyRows: ready
      .slice(0, READY_SHOWN)
      .map(({ line, recipientName, recipientPhone, governorate, areaId, areaText, codAmount }) => ({
        ...{ line, name: recipientName, phone: recipientPhone, governorate, amount: codAmount },
        areaName: areaNames.get(areaId ?? 0) ?? areaText,
      })),
    issues: issuesOf(rows),
    refusedRows: shown("problem"),
    doubtfulRows: shown("doubt"),
  };
}

async function namesOfAreas(
  tx: Tx,
  rows: readonly Pick<UploadedFields, "areaId">[],
): Promise<Map<number, string>> {
  const ids = rows.flatMap(({ areaId }) => areaId ?? []);
  const found = await tx
    .select({ id: areas.id, name: areas.name })
    .from(areas)
    .where(inArray(areas.id, ids));
  return new Map(found.map(({ id, name }) => [id, name]));
}

const IN_STATE: Record<UploadLineState, SQL | undefined> = {
  refused: isNotNull(problem),
  doubtful: and(IS_WAITING, isNotNull(doubt)),
  ready: and(IS_WAITING, isNull(doubt)),
  created: isNotNull(number),
};

/** الأسطر بترتيب الملف، كلها أو ما في حال واحدة */
export async function linesOf(
  tx: Tx,
  by: Pick<Uploader, "isHis">,
  id: number,
  { state, cursor, line, issue, corrected }: z.output<typeof uploadLinesQuery>,
): Promise<UploadLines> {
  const { columns } = await findUpload(tx, by, id);
  // نرشح قبل تقسيم الصفحات. نقرأ نصوص الأخطاء وحدها ولا نجلب بيانات الزبائن لبقية الملف.
  const matching =
    issue &&
    (
      await tx
        .select({ line: shipmentUploadRows.line, problem })
        .from(shipmentUploadRows)
        .where(and(eq(shipmentUploadRows.uploadId, id), isNotNull(problem)))
    ).flatMap(({ line, problem }) => (problem && issueOf(problem) === issue ? [line] : []));
  const rows = await tx
    .select()
    .from(shipmentUploadRows)
    .where(
      and(
        eq(shipmentUploadRows.uploadId, id),
        state && IN_STATE[state],
        line ? eq(shipmentUploadRows.line, line) : undefined,
        matching ? inArray(shipmentUploadRows.line, matching) : undefined,
        corrected ? isNotNull(shipmentUploadRows.fixes) : undefined,
        cursor ? gt(shipmentUploadRows.line, cursor) : undefined,
      ),
    )
    .orderBy(asc(shipmentUploadRows.line))
    .limit(PAGE + 1);
  const page = pageOf(rows, ({ line }) => line);
  return { ...page, items: page.items.map((row) => lineOf(row, columns)) };
}

function lineOf(
  { line, cells, fixes, ...row }: typeof shipmentUploadRows.$inferSelect,
  columns: UploadColumns,
): UploadLine {
  const values = UPLOAD_FIELD_CODES.flatMap((field) => {
    const value = uploadCell(cells, columns, fixes, field);
    return value === "" ? [] : [[field, value] as const];
  });
  return {
    line,
    state: row.number ? "created" : row.problem ? "refused" : row.doubt ? "doubtful" : "ready",
    text: row.number ? null : (row.problem ?? row.doubt),
    number: row.number,
    values: Object.fromEntries(values),
    fixed: UPLOAD_FIELD_CODES.filter((field) => fixes?.[field] !== undefined),
    isAreaKnown: row.fields === null || row.fields.areaId !== null,
  };
}
