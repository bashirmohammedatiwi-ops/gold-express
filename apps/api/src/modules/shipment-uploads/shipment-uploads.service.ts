/** ملف شحنات من التاجر: يُقرأ ويُعرض عليه ما فيه، ثم تُنشأ الصحيحة بقواعد تطبيقه نفسها */
import {
  counted,
  readTable,
  UPLOAD_LIMITS,
  type Upload,
  type UploadColumns,
  type UploadSummary,
  type uploadColumnsBody,
  type uploadRowBody,
  type uploadSentQuery,
} from "@dahab/shared";
import { and, asc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { shipmentUploadRows, shipmentUploads, stores } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { TableReader } from "../../lib/tables/table-reader.ts";
import { readRows } from "./upload-reading.ts";
import { findUpload, missingIn, summaries, type Uploaded, viewUpload } from "./upload-view.ts";

/** لحساب واحد في أيام الحفظ */
const MOST_KEPT = 200;

export class ShipmentUploads {
  readonly #db: Db;
  readonly #reader = new TableReader();

  constructor(db: Db) {
    this.#db = db;
  }

  async receive(
    member: Member,
    bytes: Buffer,
    { name, store }: z.output<typeof uploadSentQuery>,
    meta: RequestMeta,
  ): Promise<Upload> {
    const { headers, columns, rows } = readTable(
      await this.#reader.lines(bytes, member.merchantId),
    );
    if (rows.length === 0) throw invalidField("file", "الملف فارغ");
    if (rows.length > UPLOAD_LIMITS.rows) {
      throw invalidField(
        "file",
        `في الملف ${counted(rows.length, "line")}، والحد ${UPLOAD_LIMITS.rows}. قسّمه إلى ملفين`,
      );
    }
    return this.#db.asMember(member, async (tx) => {
      const { merchantId, branchId, id: memberId } = member;
      const storeId = await storeOf(tx, member, store ?? null);
      if (
        (await tx.$count(shipmentUploads, eq(shipmentUploads.merchantId, merchantId))) >= MOST_KEPT
      )
        throw new AppError(409, "uploads_full", "رفعتم ملفات كثيرة هذا الأسبوع. تواصل معنا");
      const upload = onlyRow(
        await tx
          .insert(shipmentUploads)
          .values({ merchantId, memberId, storeId, name, headers, columns })
          .returning(),
      );
      await tx
        .insert(shipmentUploadRows)
        .values(rows.map((row) => ({ ...row, uploadId: upload.id })));
      await readAgain(tx, upload);
      await writeAudit(tx, meta, {
        ...{ actor: null, member, merchantId, branchId },
        action: "own_shipment.uploaded",
        entity: { id: String(upload.id), label: name },
        after: { rows: rows.length },
      });
      return viewUpload(tx, upload.id);
    });
  }

  list(member: Member): Promise<UploadSummary[]> {
    return this.#db.asMember(member, async (tx) => summaries(tx, undefined));
  }

  get(member: Member, id: number): Promise<Upload> {
    return this.#db.asMember(member, (tx) => viewUpload(tx, id));
  }

  /** كل المرفوض كما كان في ملفه */
  refusedOf(member: Member, id: number) {
    return this.#db.asMember(member, async (tx) => ({
      upload: await viewUpload(tx, id),
      refused: await tx
        .select({ cells: shipmentUploadRows.cells, problem: shipmentUploadRows.problem })
        .from(shipmentUploadRows)
        .where(and(eq(shipmentUploadRows.uploadId, id), isNotNull(shipmentUploadRows.problem)))
        .orderBy(asc(shipmentUploadRows.line)),
    }));
  }

  /** قبل إنشاء أول شحنة منه، فلا يبقى في الملف ما قُرئ بطريقتين */
  setColumns(
    member: Member,
    id: number,
    { columns, inThousands }: z.output<typeof uploadColumnsBody>,
  ): Promise<Upload> {
    return this.#db.asMember(member, async (tx) => {
      const { headers } = await findUpload(tx, id, "update");
      const isCreated = and(
        eq(shipmentUploadRows.uploadId, id),
        isNotNull(shipmentUploadRows.number),
      );
      if ((await tx.$count(shipmentUploadRows, isCreated)) > 0) {
        throw new AppError(409, "already_creating", "أُنشئت شحنات من هذا الملف، فلا تتغير أعمدته");
      }
      if (columns.some(({ column }) => column >= headers.length)) {
        throw invalidField("columns", "اختر عموداً من الملف");
      }
      const chosen: UploadColumns = Object.fromEntries(
        columns.map(({ field, column }) => [field, column]),
      );
      const [upload] = await tx
        .update(shipmentUploads)
        .set({ columns: chosen, inThousands })
        .where(eq(shipmentUploads.id, id))
        .returning();
      if (upload) await readAgain(tx, upload);
      return viewUpload(tx, id);
    });
  }

  /** سطر واحد يصححه في الشاشة بدل أن ينزّل الملف ويرفعه. ما أُنشئ من غيره يبقى كما هو */
  correct(
    member: Member,
    id: number,
    line: number,
    { values }: z.output<typeof uploadRowBody>,
  ): Promise<Upload> {
    return this.#db.asMember(member, async (tx) => {
      const upload = await findUpload(tx, id, "update");
      const isIt = and(eq(shipmentUploadRows.uploadId, id), eq(shipmentUploadRows.line, line));
      const [row] = await tx.select().from(shipmentUploadRows).where(isIt);
      if (!row) throw notFound("السطر");
      if (row.number !== null) {
        throw new AppError(409, "already_created", "أُنشئت شحنة هذا السطر، فعدّلها من صفحتها");
      }
      const cells = upload.headers.map((_, column) => row.cells[column] ?? "");
      for (const { field, text } of values) {
        const column = upload.columns[field];
        if (column === undefined) throw invalidField("values", "ليس لهذا الحقل عمود في ملفك");
        cells[column] = text;
      }
      await tx.update(shipmentUploadRows).set({ cells }).where(isIt);
      await readAgain(tx, upload, line);
      return viewUpload(tx, id);
    });
  }
}

/** فيه هواتف زبائن، فلا يبقى بعد أن ينتهي عمله */
export const deleteOldUploads = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const before = new Date(Date.now() - UPLOAD_LIMITS.days * 86_400_000);
    await tx.delete(shipmentUploads).where(lt(shipmentUploads.createdAt, before));
  });

/** يُعرف المتجر قبل القراءة: به يُعرف رقم الطلب المستعمل. ولا يُسأل عن متجر واحد */
async function storeOf(tx: Tx, member: Member, asked: number | null): Promise<number | null> {
  const open = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.merchantId, member.merchantId), eq(stores.isActive, true)));
  const his = open.filter(({ id }) => member.allStores || member.storeIds.includes(id));
  if (asked !== null && !his.some(({ id }) => id === asked)) {
    throw invalidField("store", "ليس من متاجرك");
  }
  if (asked === null && open.length > 0 && his.length !== 1) {
    throw invalidField("store", "اختر المتجر");
  }
  return asked ?? his[0]?.id ?? null;
}

/**
 * يعيد قراءة الأسطر بأعمدة الملف كما هي الآن. only: سطر واحد تغير وحده، وتُقرأ معه البقية التي لم
 * تُنشأ ليُعرف هل صار يشبه سطراً قبله.
 */
async function readAgain(tx: Tx, upload: Uploaded, only?: number): Promise<void> {
  const isHis = and(eq(shipmentUploadRows.uploadId, upload.id), isNull(shipmentUploadRows.number));
  if (missingIn(upload.columns).length > 0) {
    await tx
      .update(shipmentUploadRows)
      .set({ fields: null, problem: null, doubt: null, isApproved: false })
      .where(isHis);
    return;
  }
  const rows = await tx
    .select({ line: shipmentUploadRows.line, cells: shipmentUploadRows.cells })
    .from(shipmentUploadRows)
    .where(isHis)
    .orderBy(asc(shipmentUploadRows.line));
  const read = await readRows(tx, upload, rows, upload);
  const values = read
    .filter(({ line }) => only === undefined || line === only)
    .map(({ line, fields, problem, doubt }) => ({ line, fields, problem, doubt }));
  await tx.execute(sql`
    update shipment_upload_rows r
    set fields = v.fields, problem = v.problem, doubt = v.doubt, is_approved = false
    from jsonb_to_recordset(${JSON.stringify(values)}::jsonb)
      as v (line integer, fields jsonb, problem text, doubt text)
    where r.upload_id = ${upload.id} and r.line = v.line`);
}
