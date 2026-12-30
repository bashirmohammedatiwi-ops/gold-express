/** ملف شحنات: يُقرأ ويُعرض ما فيه، ويُصحَّح، ثم تُنشأ الصحيحة بقواعد شاشة من رفعه */
import {
  counted,
  readTable,
  type StaffUpload,
  type staffUploadColumnsBody,
  type staffUploadLineBody,
  UPLOAD_LIMITS,
  type UploadColumns,
  type UploadLines,
  type UploadSummary,
  type uploadLinesQuery,
} from "@dahab/shared";
import { and, asc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { shipmentUploadRows, shipmentUploads } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { BATCH, drain } from "../../lib/in-turn.ts";
import { TableReader } from "../../lib/tables/table-reader.ts";
import { readRows } from "./upload-reading.ts";
import {
  countsOf,
  currentReviewVersion,
  findUpload,
  IS_KEPT,
  linesOf,
  lineVersionOf,
  missingIn,
  summaries,
  type Uploaded,
  viewUpload,
} from "./upload-view.ts";
import type { Uploader } from "./uploader.ts";

/** لتاجر واحد في أيام الحفظ */
const MOST_KEPT = 200;

function verifyEditor(by: Uploader, expectedUserId?: string) {
  if ("userId" in by.sender && expectedUserId !== undefined && by.sender.userId !== expectedUserId)
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح الملف مجدداً من حسابك.");
}

export class ShipmentUploads {
  readonly #reader = new TableReader();

  async receive(
    by: Uploader,
    bytes: Buffer,
    {
      name,
      store,
      merchantId,
      expectedOriginBranchId,
    }: {
      name: string;
      store: number | null;
      merchantId: number;
      expectedOriginBranchId?: number | undefined;
    },
    meta: RequestMeta,
  ): Promise<StaffUpload> {
    const { headers, columns, rows } = readTable(await this.#reader.lines(bytes, merchantId));
    if (rows.length === 0) throw invalidField("file", "الملف فارغ");
    if (rows.length > UPLOAD_LIMITS.rows) {
      throw invalidField(
        "file",
        `في الملف ${counted(rows.length, "line")}، والحد ${UPLOAD_LIMITS.rows}. قسّمه إلى ملفين`,
      );
    }
    return by.run(async (tx) => {
      const { storeId, branchId } = await by.outletOf(tx, merchantId, store);
      if (expectedOriginBranchId !== undefined && expectedOriginBranchId !== branchId) {
        throw new AppError(
          409,
          "origin_changed",
          "تغيّر فرع المنشأ. راجع المتجر والفرع قبل رفع الملف.",
        );
      }
      const kept = and(eq(shipmentUploads.merchantId, merchantId), IS_KEPT);
      if ((await tx.$count(shipmentUploads, kept)) >= MOST_KEPT)
        throw new AppError(409, "uploads_full", "رفعتم ملفات كثيرة هذا الأسبوع. تواصل معنا");
      const upload = onlyRow(
        await tx
          .insert(shipmentUploads)
          .values({ ...by.sender, merchantId, storeId, branchId, name, headers, columns })
          .returning(),
      );
      await tx
        .insert(shipmentUploadRows)
        .values(rows.map((row) => ({ ...row, uploadId: upload.id })));
      await readAgain(tx, upload);
      await writeAudit(tx, meta, {
        ...{ ...by.signs, merchantId, branchId },
        entity: { id: String(upload.id), label: name },
        after: { rows: rows.length },
      });
      return viewUpload(tx, by, upload.id);
    });
  }

  list(by: Uploader): Promise<UploadSummary[]> {
    return by.run((tx) => summaries(tx, and(by.isHis, IS_KEPT)));
  }

  get(by: Uploader, id: number): Promise<StaffUpload> {
    return by.run((tx) => viewUpload(tx, by, id));
  }

  lines(by: Uploader, id: number, query: z.output<typeof uploadLinesQuery>): Promise<UploadLines> {
    return by.run((tx) => linesOf(tx, by, id, query));
  }

  /** كل المرفوض كما كان في ملفه */
  refusedOf(by: Uploader, id: number) {
    return by.run(async (tx) => ({
      upload: await viewUpload(tx, by, id),
      refused: await tx
        .select({ cells: shipmentUploadRows.cells, problem: shipmentUploadRows.problem })
        .from(shipmentUploadRows)
        .where(and(eq(shipmentUploadRows.uploadId, id), isNotNull(shipmentUploadRows.problem)))
        .orderBy(asc(shipmentUploadRows.line)),
    }));
  }

  /** قبل إنشاء أول شحنة منه، فلا يبقى في الملف ما قُرئ بطريقتين */
  setColumns(
    by: Uploader,
    id: number,
    {
      columns,
      inThousands,
      expectedReviewVersion,
      expectedUserId,
    }: z.output<typeof staffUploadColumnsBody>,
  ): Promise<StaffUpload> {
    return by.run(async (tx) => {
      const original = await findUpload(tx, by, id, "update");
      verifyEditor(by, expectedUserId);
      if (
        expectedReviewVersion !== undefined &&
        expectedReviewVersion !== (await currentReviewVersion(tx, original))
      ) {
        throw new AppError(
          409,
          "review_changed",
          "تغيّر الملف بعد فتحه. راجع الأعمدة من جديد قبل حفظها.",
        );
      }
      const isCreated = and(
        eq(shipmentUploadRows.uploadId, id),
        isNotNull(shipmentUploadRows.number),
      );
      if ((await tx.$count(shipmentUploadRows, isCreated)) > 0) {
        throw new AppError(409, "already_creating", "أُنشئت شحنات من هذا الملف، فلا تتغير أعمدته");
      }
      if (columns.some(({ column }) => column >= original.headers.length)) {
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
      if (upload) {
        // لا تبقى الموافقة السابقة على سطر سيُقرأ من أعمدة أو بوحدة مبلغ مختلفة.
        await tx
          .update(shipmentUploadRows)
          .set({ isApproved: false })
          .where(
            and(
              eq(shipmentUploadRows.uploadId, id),
              shipmentUploadRows.isApproved,
              isNull(shipmentUploadRows.number),
            ),
          );
        await readAgain(tx, upload);
      }
      return viewUpload(tx, by, id);
    });
  }

  /** تصحيح سطر في مكانه. يُقرأ الملف كله بعده: تصحيح رقم مكرر يحرر السطر الذي رُفض بسببه */
  fixLine(
    by: Uploader,
    { id, line }: { id: number; line: number },
    { values, expectedLineVersion, expectedUserId }: z.output<typeof staffUploadLineBody>,
  ): Promise<StaffUpload> {
    return by.run(async (tx) => {
      const upload = await findUpload(tx, by, id, "update");
      verifyEditor(by, expectedUserId);
      const isIt = and(eq(shipmentUploadRows.uploadId, id), eq(shipmentUploadRows.line, line));
      const [row] = await tx.select().from(shipmentUploadRows).where(isIt);
      if (!row) throw notFound("السطر");
      if (expectedLineVersion !== undefined && expectedLineVersion !== lineVersionOf(upload, row)) {
        throw new AppError(
          409,
          "review_changed",
          "تغيّر السطر أو أعمدة الملف. راجع القيم الحالية قبل حفظ التصحيح.",
        );
      }
      if (missingIn(upload.columns).length > 0) {
        throw new AppError(409, "columns_missing", "اختر أعمدة الملف أولاً");
      }
      if (row.number) {
        throw new AppError(409, "already_created", `أُنشئت شحنته ${row.number}. عدّلها من صفحتها`);
      }
      await tx
        .update(shipmentUploadRows)
        .set({ fixes: { ...row.fixes, ...values }, isApproved: false })
        .where(isIt);
      await readAgain(tx, upload);
      return viewUpload(tx, by, id);
    });
  }
}

/** فيه هواتف زبائن، فلا يبقى منه بعد أن ينتهي عمله إلا أعداده */
export const deleteOldUploads = (db: Db): Promise<void> => {
  const before = new Date(Date.now() - UPLOAD_LIMITS.days * 86_400_000);
  return drain(
    (after) =>
      db.asSystem((tx) =>
        tx
          .select({ id: shipmentUploads.id })
          .from(shipmentUploads)
          .where(
            and(
              lt(shipmentUploads.createdAt, before),
              IS_KEPT,
              sql`${shipmentUploads.id} > ${after}`,
            ),
          )
          .orderBy(asc(shipmentUploads.id))
          .limit(BATCH),
      ),
    ({ id }) =>
      db.asSystem(async (tx) => {
        // العناوين المسمّاة بأول ما تحتها فيها هواتف أيضاً
        await tx
          .update(shipmentUploads)
          .set({ counts: await countsOf(tx, id), headers: [], columns: {} })
          .where(eq(shipmentUploads.id, id));
        await tx.delete(shipmentUploadRows).where(eq(shipmentUploadRows.uploadId, id));
      }),
  );
};

/** يعيد قراءة ما لم يُنشأ بأعمدة الملف وتصحيحاته كما هي الآن */
async function readAgain(tx: Tx, upload: Uploaded): Promise<void> {
  const isWaiting = and(
    eq(shipmentUploadRows.uploadId, upload.id),
    isNull(shipmentUploadRows.number),
    eq(shipmentUploadRows.isApproved, false),
  );
  if (missingIn(upload.columns).length > 0) {
    await tx
      .update(shipmentUploadRows)
      .set({ fields: null, problem: null, doubt: null })
      .where(isWaiting);
    return;
  }
  const rows = await tx
    .select({
      line: shipmentUploadRows.line,
      cells: shipmentUploadRows.cells,
      fixes: shipmentUploadRows.fixes,
    })
    .from(shipmentUploadRows)
    .where(isWaiting)
    .orderBy(asc(shipmentUploadRows.line));
  const read = await readRows(tx, upload, rows, upload);
  const values = read.map(({ line, fields, problem, doubt }) => ({ line, fields, problem, doubt }));
  await tx.execute(sql`
    update shipment_upload_rows r
    set fields = v.fields, problem = v.problem, doubt = v.doubt
    from jsonb_to_recordset(${JSON.stringify(values)}::jsonb)
      as v (line integer, fields jsonb, problem text, doubt text)
    where r.upload_id = ${upload.id} and r.line = v.line`);
}
