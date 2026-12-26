/** ملف شحنات من التاجر: يُقرأ ويُعرض عليه ما فيه، ثم تُنشأ الصحيحة بقواعد تطبيقه نفسها */
import {
  readTable,
  UPLOAD_LIMITS,
  type Upload,
  type UploadColumns,
  type UploadSummary,
  type uploadColumnsBody,
  type uploadSentQuery,
} from "@dahab/shared";
import { and, asc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { shipmentUploadRows, shipmentUploads, stores } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, fromUniqueViolation, invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { inWorker, Turns } from "../../lib/turns.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import type { FileRead } from "./read-file.worker.ts";
import { isOldExcel } from "./table-file.ts";
import { readRows } from "./upload-reading.ts";
import {
  findUpload,
  IS_WAITING,
  missingIn,
  summaries,
  type Uploaded,
  viewUpload,
} from "./upload-view.ts";

/** ملفات تنتظر دورها في السيرفر الواحد */
const MOST_READING = 20;
/** أكبر ملف مقبول يأخذ أقل من نصفها */
const READING_LIMITS = { memoryMb: 512, ms: 15_000 };
/** لحساب واحد في أيام الحفظ */
const MOST_KEPT = 200;
/** يُنشأ من الملف في الطلب الواحد، ثم يطلب التطبيق ما بعدها فيرى صاحبه أين وصل */
const AT_A_TIME = 100;
/** في الوقت نفسه، فتبقى اتصالات القاعدة لغيرها */
const AT_ONCE = 4;
export class ShipmentUploads {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;
  readonly #turns = new Turns(MOST_READING, "ملفات كثيرة الآن. حاول بعد دقيقة");

  constructor(db: Db, writer: OwnShipmentsWriter) {
    this.#db = db;
    this.#writer = writer;
  }

  async receive(
    member: Member,
    bytes: Buffer,
    { name, store }: z.output<typeof uploadSentQuery>,
    meta: RequestMeta,
  ): Promise<Upload> {
    const { headers, columns, rows } = readTable(await this.#linesOf(bytes));
    if (rows.length === 0) throw invalidField("file", "الملف فارغ");
    if (rows.length > UPLOAD_LIMITS.rows) {
      throw invalidField(
        "file",
        `في الملف ${rows.length} سطراً، والحد ${UPLOAD_LIMITS.rows}. قسّمه إلى ملفين`,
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

  /** كل شحنة في معاملتها مع سطرها، فالانقطاع والضغطة الثانية لا ينشئانها مرتين */
  async create(member: Member, id: number, withDoubtful: boolean, meta: RequestMeta) {
    const chosen = and(
      eq(shipmentUploadRows.uploadId, id),
      IS_WAITING,
      withDoubtful ? undefined : isNull(shipmentUploadRows.doubt),
    );
    const { upload, lines, allowOpen } = await this.#db.asMember(member, async (tx) => ({
      upload: await findUpload(tx, id),
      lines: await tx
        .select({ line: shipmentUploadRows.line })
        .from(shipmentUploadRows)
        .where(chosen)
        .orderBy(asc(shipmentUploadRows.line))
        .limit(AT_A_TIME),
      allowOpen: await opensBeforePaying(tx, member.merchantId),
    }));
    const work = async () => {
      for (let next = lines.shift(); next; next = lines.shift()) {
        await this.#createOne(member, upload, next.line, allowOpen, meta);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    return this.#db.asMember(member, async (tx) => {
      const isCreated = and(
        eq(shipmentUploadRows.uploadId, id),
        isNotNull(shipmentUploadRows.number),
      );
      return {
        created: await tx.$count(shipmentUploadRows, isCreated),
        left: await tx.$count(shipmentUploadRows, chosen),
      };
    });
  }

  async #createOne(
    member: Member,
    { id, storeId }: Uploaded,
    line: number,
    allowOpen: boolean,
    meta: RequestMeta,
  ): Promise<void> {
    const isIt = and(eq(shipmentUploadRows.uploadId, id), eq(shipmentUploadRows.line, line));
    try {
      await this.#db.asMember(member, async (tx) => {
        // لا تتغير أعمدة الملف وهي تُنشأ
        await findUpload(tx, id, "share");
        const [row] = await tx
          .select({ fields: shipmentUploadRows.fields })
          .from(shipmentUploadRows)
          .where(and(isIt, IS_WAITING))
          .for("update", { skipLocked: true });
        if (!row?.fields) return;
        const fields = { ...row.fields, storeId, allowOpen };
        const { number } = await this.#writer.insertIn(tx, member, fields, meta);
        await tx.update(shipmentUploadRows).set({ number }).where(isIt);
      });
    } catch (error) {
      // تغيّر شيء بعد القراءة: مبلغ لا سعر لمنطقته، أو رقم طلب استُعمل
      const refused = error instanceof AppError ? error : fromUniqueViolation(error);
      if (!refused) throw error;
      await this.#db.asMember(member, (tx) =>
        tx
          .update(shipmentUploadRows)
          .set({ problem: refused.message })
          .where(and(isIt, IS_WAITING)),
      );
    }
  }

  async #linesOf(bytes: Buffer): Promise<string[][]> {
    if (isOldExcel(bytes)) {
      throw invalidField("file", "هذه نسخة Excel قديمة. افتحها واحفظها بصيغة xlsx");
    }
    const file = new URL("./read-file.worker.ts", import.meta.url);
    try {
      const answer = await this.#turns.take(() => inWorker(file, bytes, READING_LIMITS));
      const read: FileRead = JSON.parse(answer.toString());
      if ("refused" in read) throw invalidField("file", read.refused);
      return read.lines;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw invalidField("file", "لم نستطع فتح الملف. احفظه بصيغة xlsx أو CSV وارفعه من جديد");
    }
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

/** يعيد قراءة كل الأسطر بأعمدة الملف كما هي الآن */
async function readAgain(tx: Tx, upload: Uploaded): Promise<void> {
  const isHis = eq(shipmentUploadRows.uploadId, upload.id);
  if (missingIn(upload.columns).length > 0) {
    await tx
      .update(shipmentUploadRows)
      .set({ fields: null, problem: null, doubt: null })
      .where(isHis);
    return;
  }
  const rows = await tx
    .select({ line: shipmentUploadRows.line, cells: shipmentUploadRows.cells })
    .from(shipmentUploadRows)
    .where(isHis)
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
