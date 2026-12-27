/** صورة البضاعة قبل بيعها، وصورة محضر إتلافها */
import { MOST_GOODS_PHOTOS } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { companyGoods, goodsPhotos, photos } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { keepPhoto, photoHash } from "../photos/photo-files.ts";
import { goodsInScope, type LockedGoods, lockGoods } from "./goods-file.ts";

export class GoodsPhotos {
  readonly #db: Db;
  readonly #store: FileStore;

  constructor(db: Db, store: FileStore) {
    this.#db = db;
    this.#store = store;
  }

  /** الرفض قبل أن نصغّر الصورة ونحفظها، ثم يُعاد الفحص مع التسجيل */
  async add(
    actor: Actor,
    id: number,
    { photo, isRecord }: { photo: Buffer; isRecord: boolean },
    meta: RequestMeta,
  ): Promise<void> {
    const hash = photoHash(photo);
    const find = async (tx: Tx) => {
      const goods = await lockGoods(tx, and(eq(companyGoods.id, id), goodsInScope(actor)));
      return { goods, decisionId: await placeOf(tx, goods, hash, isRecord) };
    };
    await this.#db.asActor(actor, find);
    const files = await keepPhoto(this.#store, photo);
    await this.#db.asActor(actor, async (tx) => {
      const { goods, decisionId } = await find(tx);
      const { merchantId, branchId } = goods.row;
      await elevated(tx, async () => {
        const { id: photoId } = onlyRow(
          await tx
            .insert(photos)
            .values({ ...files, hash, merchantId, userId: actor.id })
            .returning({ id: photos.id }),
        );
        await tx.insert(goodsPhotos).values({ photoId, goodsId: id, decisionId });
      });
      await writeAudit(tx, meta, {
        ...{ actor, action: "goods.photographed", branchId },
        entity: { id, label: goods.shipment.number },
        after: { record: isRecord },
      });
    });
  }
}

/** إلى أي قرار تنتمي. null لصورة البضاعة نفسها، وتُضاف ما دامت في مخزننا */
async function placeOf(
  tx: Tx,
  { row, decision }: LockedGoods,
  hash: string,
  isRecord: boolean,
): Promise<number | null> {
  if (row.status !== "stored") throw new AppError(409, "not_stored", "ليست في مخزننا الآن");
  const isDestroying =
    decision?.action === "destroy" && decision.status === "approved" && decision.doneBy === null;
  if (isRecord && !isDestroying) {
    throw new AppError(409, "not_destroying", "المحضر يُصوّر بعد الموافقة على إتلافها");
  }
  const known = await elevated(tx, () =>
    tx
      .select({ hash: photos.hash, decisionId: goodsPhotos.decisionId })
      .from(goodsPhotos)
      .innerJoin(photos, eq(photos.id, goodsPhotos.photoId))
      .where(eq(goodsPhotos.goodsId, row.id)),
  );
  if (known.some((one) => one.hash === hash)) {
    throw invalidField("photo", "هذه الصورة مضافة من قبل");
  }
  const decisionId = isRecord && decision ? decision.id : null;
  if (known.filter((one) => one.decisionId === decisionId).length >= MOST_GOODS_PHOTOS) {
    throw invalidField("photo", `يكفي ${MOST_GOODS_PHOTOS} صور`);
  }
  return decisionId;
}
