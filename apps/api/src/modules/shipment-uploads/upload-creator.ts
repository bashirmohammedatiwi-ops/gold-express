/** إنشاء شحنات الملف. كل شحنة في معاملتها مع سطرها، فالانقطاع والضغطة الثانية لا ينشئانها مرتين */
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { shipmentUploadRows } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { batchTurns } from "../../lib/batch-turns.ts";
import { AppError, fromUniqueViolation } from "../../lib/errors.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import { doubtNow } from "./upload-reading.ts";
import { findUpload, IS_WAITING, type Uploaded } from "./upload-view.ts";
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
) {
  const { merchantId } = await by.run((tx) => findUpload(tx, by, id));
  return batchTurns.run(merchantId, async () => {
    if (withDoubtful) await approveDoubtful(by, id);
    await createSome(by, id, meta);
    return by.run(async (tx) => ({
      created: await tx.$count(
        shipmentUploadRows,
        and(ofUpload(id), isNotNull(shipmentUploadRows.number)),
      ),
      left: await tx.$count(shipmentUploadRows, readyIn(id)),
    }));
  });
}

const approveDoubtful = (by: Uploader, id: number) =>
  by.run((tx) =>
    tx
      .update(shipmentUploadRows)
      .set({ doubt: null, isApproved: true })
      .where(and(ofUpload(id), IS_WAITING, isNotNull(shipmentUploadRows.doubt))),
  );

async function createSome(by: Uploader, id: number, meta: RequestMeta): Promise<void> {
  const { upload, lines, allowOpen } = await by.run(async (tx) => {
    const found = await findUpload(tx, by, id);
    return {
      upload: found,
      lines: await tx
        .select({ line: shipmentUploadRows.line })
        .from(shipmentUploadRows)
        .where(readyIn(id))
        .orderBy(asc(shipmentUploadRows.line))
        .limit(AT_A_TIME),
      allowOpen: await opensBeforePaying(tx, found.merchantId),
    };
  });
  const work = async () => {
    for (let next = lines.shift(); next; next = lines.shift()) {
      await createOne(by, upload, next.line, allowOpen, meta);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
}

async function createOne(
  by: Uploader,
  upload: Uploaded,
  line: number,
  allowOpen: boolean,
  meta: RequestMeta,
): Promise<void> {
  const isIt = and(ofUpload(upload.id), eq(shipmentUploadRows.line, line));
  try {
    await by.run(async (tx) => {
      // لا تتغير أعمدة الملف وهي تُنشأ
      await findUpload(tx, by, upload.id, "share");
      const [row] = await tx
        .select({ fields: shipmentUploadRows.fields, isApproved: shipmentUploadRows.isApproved })
        .from(shipmentUploadRows)
        .where(and(isIt, IS_WAITING))
        .for("update", { skipLocked: true });
      if (!row?.fields) return;
      const doubt = row.isApproved ? null : await doubtNow(tx, upload, row.fields);
      if (doubt) {
        await tx.update(shipmentUploadRows).set({ doubt }).where(isIt);
        return;
      }
      const { merchantId, storeId } = upload;
      const fields = { ...row.fields, merchantId, storeId, allowOpen };
      const { number } = await by.insert(tx, fields, meta);
      await tx.update(shipmentUploadRows).set({ number }).where(isIt);
    });
  } catch (error) {
    // تغيّر شيء بعد القراءة: مبلغ لا سعر لمنطقته، أو رقم طلب استُعمل
    const refused = error instanceof AppError ? error : fromUniqueViolation(error);
    if (!refused) throw error;
    await by.run((tx) =>
      tx.update(shipmentUploadRows).set({ problem: refused.message }).where(and(isIt, IS_WAITING)),
    );
  }
}
