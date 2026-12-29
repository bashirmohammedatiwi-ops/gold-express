/** إنشاء شحنات الملف. كل شحنة في معاملتها مع سطرها، فالانقطاع والضغطة الثانية لا ينشئانها مرتين */
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { shipmentUploadRows } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { batchTurns } from "../../lib/batch-turns.ts";
import { AppError, fromUniqueViolation } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import type { OwnShipmentsWriter } from "../merchant-shipments/own-shipments.writer.ts";
import { opensBeforePaying } from "../merchants/opening-rule.ts";
import { doubtNow } from "./upload-reading.ts";
import { findUpload, IS_WAITING, type Uploaded } from "./upload-view.ts";

/** يُنشأ من الملف في الطلب الواحد، ثم يطلب التطبيق ما بعدها فيرى صاحبه أين وصل */
const AT_A_TIME = 100;
/** في الوقت نفسه، فتبقى اتصالات القاعدة لغيرها */
const AT_ONCE = 4;

const ofUpload = (id: number) => eq(shipmentUploadRows.uploadId, id);
/** جاهزة، أو شُك فيها ووافق عليها */
const readyIn = (id: number) => and(ofUpload(id), IS_WAITING, isNull(shipmentUploadRows.doubt));

export class UploadCreator {
  readonly #db: Db;
  readonly #writer: OwnShipmentsWriter;

  constructor(db: Db, writer: OwnShipmentsWriter) {
    this.#db = db;
    this.#writer = writer;
  }

  create(member: Member, id: number, withDoubtful: boolean, meta: RequestMeta) {
    return batchTurns.run(member.merchantId, async () => {
      if (withDoubtful) await this.#approveDoubtful(member, id);
      await this.#createSome(member, id, meta);
      return this.#db.asMember(member, async (tx) => ({
        created: await tx.$count(
          shipmentUploadRows,
          and(ofUpload(id), isNotNull(shipmentUploadRows.number)),
        ),
        left: await tx.$count(shipmentUploadRows, readyIn(id)),
      }));
    });
  }

  #approveDoubtful(member: Member, id: number) {
    return this.#db.asMember(member, (tx) =>
      tx
        .update(shipmentUploadRows)
        .set({ doubt: null, isApproved: true })
        .where(and(ofUpload(id), IS_WAITING, isNotNull(shipmentUploadRows.doubt))),
    );
  }

  async #createSome(member: Member, id: number, meta: RequestMeta): Promise<void> {
    const { upload, lines, allowOpen } = await this.#db.asMember(member, async (tx) => ({
      upload: await findUpload(tx, id),
      lines: await tx
        .select({ line: shipmentUploadRows.line })
        .from(shipmentUploadRows)
        .where(readyIn(id))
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
  }

  async #createOne(
    member: Member,
    upload: Uploaded,
    line: number,
    allowOpen: boolean,
    meta: RequestMeta,
  ): Promise<void> {
    const isIt = and(ofUpload(upload.id), eq(shipmentUploadRows.line, line));
    try {
      await this.#db.asMember(member, async (tx) => {
        // لا تتغير أعمدة الملف وهي تُنشأ
        await findUpload(tx, upload.id, "share");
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
        const fields = { ...row.fields, storeId: upload.storeId, allowOpen };
        const { number } = await this.#writer.insertIn(tx, member, fields, meta, "excel");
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
}
