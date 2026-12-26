/** الملف كما يراه التاجر: ما الجاهز فيه، وما المرفوض وسببه */
import {
  looksInThousands,
  NEEDED_COLUMNS,
  UPLOAD_FIELD_CODES,
  type Upload,
  type UploadColumns,
  type UploadSummary,
} from "@dahab/shared";
import { and, asc, desc, eq, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import {
  merchantMembers,
  shipmentUploadRows,
  shipmentUploads,
  stores,
} from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";

export type Uploaded = typeof shipmentUploads.$inferSelect;

/** ما يُعرض على الشاشة من المرفوض. والباقي في الملف الذي ينزل */
const SHOWN = 100;

const IS_VALID = and(isNull(shipmentUploadRows.problem), isNotNull(shipmentUploadRows.fields));
/** صحيح ولم تُنشأ شحنته بعد */
export const IS_WAITING = and(IS_VALID, isNull(shipmentUploadRows.number));
const countIf = (condition: SQL | undefined) =>
  sql<number>`count(*) filter (where ${condition})::int`;

/** بغيرها لا يُقرأ سطر */
export const missingIn = (columns: UploadColumns) =>
  NEEDED_COLUMNS.filter((field) => columns[field] === undefined);

/** لا يجد غير ملفاته، لأن القاعدة تحجب ما ليس له */
export async function findUpload(tx: Tx, id: number, lock?: "update" | "share"): Promise<Uploaded> {
  const query = tx.select().from(shipmentUploads).where(eq(shipmentUploads.id, id));
  const [upload] = await (lock ? query.for(lock) : query);
  if (!upload) throw notFound("الملف");
  return upload;
}

export async function summaries(tx: Tx, where: SQL | undefined): Promise<UploadSummary[]> {
  const { doubt, number, problem } = shipmentUploadRows;
  const found = await tx
    .select({
      id: shipmentUploads.id,
      name: shipmentUploads.name,
      storeId: shipmentUploads.storeId,
      storeName: stores.name,
      byName: merchantMembers.fullName,
      createdAt: shipmentUploads.createdAt,
      rows: sql<number>`count(*)::int`,
      ready: countIf(and(IS_WAITING, isNull(doubt))),
      doubtful: countIf(and(IS_WAITING, isNotNull(doubt))),
      refused: countIf(isNotNull(problem)),
      created: countIf(isNotNull(number)),
    })
    .from(shipmentUploads)
    .innerJoin(shipmentUploadRows, eq(shipmentUploadRows.uploadId, shipmentUploads.id))
    .innerJoin(merchantMembers, eq(merchantMembers.id, shipmentUploads.memberId))
    .leftJoin(stores, eq(stores.id, shipmentUploads.storeId))
    .where(where)
    .groupBy(shipmentUploads.id, stores.name, merchantMembers.fullName)
    .orderBy(desc(shipmentUploads.id))
    .limit(50);
  return found.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function viewUpload(tx: Tx, id: number): Promise<Upload> {
  const { columns, headers, inThousands } = await findUpload(tx, id);
  const summary = onlyRow(await summaries(tx, eq(shipmentUploads.id, id)));
  const rows = await tx
    .select()
    .from(shipmentUploadRows)
    .where(eq(shipmentUploadRows.uploadId, id))
    .orderBy(asc(shipmentUploadRows.line));
  const textAt = (cells: string[], index: number | undefined) =>
    (index === undefined ? null : cells[index]) || null;
  const shown = (kind: "problem" | "doubt") =>
    rows
      .flatMap(({ line, cells, number, ...row }) => {
        const text = kind === "doubt" && (number || row.problem) ? null : row[kind];
        if (text === null) return [];
        const [name, phone] = [textAt(cells, columns.name), textAt(cells, columns.phone)];
        return [{ line, name, phone, text }];
      })
      .slice(0, SHOWN);
  return {
    ...summary,
    headers,
    columns: UPLOAD_FIELD_CODES.flatMap((field) => {
      const column = columns[field];
      return column === undefined ? [] : [{ field, column }];
    }),
    missing: missingIn(columns),
    inThousands,
    asksThousands: looksInThousands(rows, columns),
    withoutArea: rows.filter(({ fields, problem }) => !problem && fields?.areaId === null).length,
    refusedRows: shown("problem"),
    doubtfulRows: shown("doubt"),
  };
}
