/** صورة البضاعة قبل حفظ شحنتها: تُرفع وحدها، ثم تُربط بالشحنة في معاملة إنشائها */
import { PHOTO_LIMITS, type Photo } from "@dahab/shared";
import { and, asc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchants, parcelPhotos, photos } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { merchantsInScope } from "../../lib/scope.ts";
import { assertRoom, isRecent, keepPhoto, photoHash } from "../photos/photo-files.ts";
import { photoOf } from "../photos/photo-links.ts";
import type { ShipmentRow } from "./shipment-row.ts";

const isBy = ({ id }: Actor) => eq(photos.userId, id);
const isLinked = sql`exists (select 1 from ${parcelPhotos} where ${parcelPhotos.photoId} = ${photos.id})`;

interface Sent {
  merchantId: number;
  takenAt: string | undefined;
  bytes: Buffer;
}

/** يصوّرها موظف الفرع. التاجر يرفع صورته من تطبيقه */
export class GoodsPhotos {
  readonly #db: Db;
  readonly #store: FileStore;

  constructor(db: Db, store: FileStore) {
    this.#db = db;
    this.#store = store;
  }

  async receive(actor: Actor, { merchantId, takenAt, bytes }: Sent): Promise<Photo> {
    const hash = photoHash(bytes);
    const again = async (tx: Tx) => {
      const mine = and(eq(merchants.id, merchantId), merchantsInScope(actor));
      if ((await tx.$count(merchants, mine)) === 0) {
        throw invalidField("merchantId", "التاجر غير موجود");
      }
      // انقطع الاتصال فأُرسلت مرتين
      const [known] = await tx
        .select()
        .from(photos)
        .where(
          and(
            ...[isBy(actor), eq(photos.merchantId, merchantId), eq(photos.hash, hash)],
            ...[isRecent, isNull(photos.removedAt), sql`not ${isLinked}`],
          ),
        )
        .limit(1);
      if (!known) await assertRoom(tx, isBy(actor), PHOTO_LIMITS.perCourierDay);
      return known;
    };
    const before = await this.#db.asActor(actor, again);
    if (before) return photoOf(before);
    const files = await keepPhoto(this.#store, bytes);
    return this.#db.asActor(actor, async (tx) => {
      const known = await again(tx);
      if (known) return photoOf(known);
      const row = await elevated(tx, () =>
        tx
          .insert(photos)
          .values({
            ...{ merchantId, userId: actor.id, hash, ...files },
            takenAt:
              takenAt === undefined ? null : new Date(Math.min(Date.parse(takenAt), Date.now())),
          })
          .returning(),
      );
      return photoOf(onlyRow(row));
    });
  }
}

/** صورٌ رفعها هو قبل لحظات لهذا التاجر، ولم تُربط بشحنة أخرى */
export async function linkGoodsPhotos(
  tx: Tx,
  { id: shipmentId, merchantId }: Pick<ShipmentRow, "id" | "merchantId">,
  photoIds: readonly number[],
  isHis: SQL,
): Promise<void> {
  if (photoIds.length === 0) return;
  const wanted = [...new Set(photoIds)];
  await elevated(tx, async () => {
    // القفل يمنع شحنتين معاً من الصورة نفسها
    const his = await tx
      .select({ id: photos.id, isLinked: sql<boolean>`${isLinked}` })
      .from(photos)
      .where(
        and(
          inArray(photos.id, wanted),
          eq(photos.merchantId, merchantId),
          isHis,
          isNull(photos.removedAt),
        ),
      )
      .orderBy(asc(photos.id))
      .for("update");
    if (his.length < wanted.length)
      throw invalidField("photoIds", "الصورة غير موجودة. صوّرها من جديد");
    if (his.some((photo) => photo.isLinked)) {
      throw invalidField("photoIds", "هذه صورة شحنة أخرى. صوّر هذه وحدها");
    }
    await tx.insert(parcelPhotos).values(wanted.map((photoId) => ({ photoId, shipmentId })));
  });
}
