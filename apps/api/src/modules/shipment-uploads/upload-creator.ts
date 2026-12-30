/** إنشاء شحنات الملف. كل شحنة في معاملتها مع سطرها، فالانقطاع والضغطة الثانية لا ينشئانها مرتين */
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { shipmentUploadRows } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { batchTurns } from "../../lib/batch-turns.ts";
import { AppError, fromUniqueViolation } from "../../lib/errors.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import { doubtNow } from "./upload-reading.ts";
import {
  countsOf,
  currentReviewVersion,
  findUpload,
  IS_WAITING,
  type Uploaded,
} from "./upload-view.ts";
import type { Uploader } from "./uploader.ts";

/** يُنشأ من الملف في الطلب الواحد، ثم يطلب التطبيق ما بعدها فيرى صاحبه أين وصل */
const AT_A_TIME = 100;
/** في الوقت نفسه، فتبقى اتصالات القاعدة لغيرها */
const AT_ONCE = 4;

const ofUpload = (id: number) => eq(shipmentUploadRows.uploadId, id);
/** جاهزة، أو شُك فيها ووافق عليها */
const readyIn = (id: number) => and(ofUpload(id), IS_WAITING, isNull(shipmentUploadRows.doubt));

export async function createFrom(
  by: Uploader,
  id: number,
  withDoubtful: boolean,
  meta: RequestMeta,
  expectedReviewVersion?: string,
) {
  const { merchantId } = await by.run((tx) => findUpload(tx, by, id));
  return batchTurns.run(merchantId, async () => {
    await createSome(by, id, withDoubtful, meta, expectedReviewVersion);
    return by.run(async (tx) => {
      const { created, ready } = await countsOf(tx, id);
      return { created, left: ready };
    });
  });
}

async function createSome(
  by: Uploader,
  id: number,
  withDoubtful: boolean,
  meta: RequestMeta,
  expectedReviewVersion?: string,
): Promise<void> {
  const { upload, lines, allowOpen } = await by.run(async (tx) => {
    const found = await findUpload(tx, by, id, withDoubtful ? "update" : "share");
    const current = await by.outletOf(tx, found.merchantId, found.storeId);
    if (current.branchId !== found.branchId || current.storeId !== found.storeId)
      throw new AppError(
        409,
        "origin_changed",
        "تغيّر منشأ الملف. راجع المتجر والفرع قبل رفع الأسطر المتبقية من جديد.",
      );
    if (withDoubtful) {
      // القفل نفسه الذي يأخذه تصحيح السطر أو الأعمدة، حتى اكتمال اعتماد المراجعة.
      if (
        expectedReviewVersion !== undefined &&
        expectedReviewVersion !== (await currentReviewVersion(tx, found))
      ) {
        throw new AppError(
          409,
          "review_changed",
          "تغيّر الملف بعد مراجعته. راجع الأسطر من جديد قبل اعتمادها.",
        );
      }
      await tx
        .update(shipmentUploadRows)
        .set({ doubt: null, isApproved: true })
        .where(and(ofUpload(id), IS_WAITING, isNotNull(shipmentUploadRows.doubt)));
    }
    return {
      upload: found,
      lines: await tx
        .select({ line: shipmentUploadRows.line, revision: sql<string>`xmin::text` })
        .from(shipmentUploadRows)
        .where(readyIn(id))
        .orderBy(asc(shipmentUploadRows.line))
        .limit(AT_A_TIME),
      allowOpen: await opensBeforePaying(tx, found.merchantId),
    };
  });
  const work = async () => {
    for (let next = lines.shift(); next; next = lines.shift()) {
      try {
        await createOne(by, upload, next, allowOpen, meta);
      } catch (error) {
        lines.length = 0;
        throw error;
      }
    }
  };
  // لا نحرّر دور التاجر قبل انتهاء المعاملات التي بدأت فعلاً.
  const results = await Promise.allSettled(Array.from({ length: AT_ONCE }, work));
  for (const result of results) if (result.status === "rejected") throw result.reason;
}

async function createOne(
  by: Uploader,
  upload: Uploaded,
  { line, revision }: { line: number; revision: string },
  allowOpen: boolean,
  meta: RequestMeta,
): Promise<void> {
  // تغيّر xmin يعني أن السطر عُدّل بعد اختياره. لا ننشئ نسخة جديدة ولا نسجّل عليها رفض القديمة.
  const isIt = and(
    readyIn(upload.id),
    eq(shipmentUploadRows.line, line),
    sql`xmin::text = ${revision}`,
  );
  try {
    await by.run(async (tx) => {
      // لا تتغير أعمدة الملف وهي تُنشأ
      await findUpload(tx, by, upload.id, "share");
      const [row] = await tx
        .select({ fields: shipmentUploadRows.fields, isApproved: shipmentUploadRows.isApproved })
        .from(shipmentUploadRows)
        .where(isIt)
        .for("update", { skipLocked: true });
      if (!row?.fields) return;
      const doubt = row.isApproved ? null : await doubtNow(tx, upload, row.fields);
      if (doubt) {
        await tx.update(shipmentUploadRows).set({ doubt }).where(isIt);
        return;
      }
      const { merchantId, storeId } = upload;
      const fields = { ...row.fields, merchantId, storeId, allowOpen };
      const { number } = await by.insert(tx, fields, meta, upload.branchId);
      await tx.update(shipmentUploadRows).set({ number }).where(isIt);
    });
  } catch (error) {
    if (
      error instanceof AppError &&
      (error.code === "origin_changed" ||
        (error.status === 422 && (error.fields?.merchantId || error.fields?.storeId)))
    )
      throw error;
    // تغيّر شيء بعد القراءة: مبلغ لا سعر لمنطقته، أو رقم طلب استُعمل
    const refused = error instanceof AppError ? error : fromUniqueViolation(error);
    if (!refused) throw error;
    await by.run((tx) =>
      tx.update(shipmentUploadRows).set({ problem: refused.message }).where(isIt),
    );
  }
}
