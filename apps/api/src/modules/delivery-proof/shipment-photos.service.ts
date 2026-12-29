/** صور المندوب عند الزبون: يُسجل رقمها مع النتيجة، ويصل ملفها بعدها */
import type { Photo } from "@dahab/shared";
import { and, asc, eq, inArray, isNull, notExists } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { photos, pickupChecks, shipmentPhotos, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { assertCourierRoom, keepPhoto, photoHash } from "../photos/photo-files.ts";
import { photoOf } from "../photos/photo-links.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { photoArrived } from "./delivery-place.ts";

/** الملف قد يكون سبق النتيجة، فلا يتكرر سطره */
export async function expectPhotos(
  tx: Tx,
  courier: Actor,
  row: Pick<ShipmentRow, "id">,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  await tx
    .insert(shipmentPhotos)
    .values(ids.map((id) => ({ id, shipmentId: row.id, courierId: courier.id })))
    .onConflictDoNothing();
}

/** صورة يقرر بها غيره وهو لا يرى الشحنة، فلا تُقبل صورة شحنة أخرى أو مندوب آخر */
export async function expectOwnPhoto(
  tx: Tx,
  courier: Actor,
  row: Pick<ShipmentRow, "id">,
  id: string,
): Promise<void> {
  await expectPhotos(tx, courier, row, [id]);
  const isHis = await elevated(tx, () =>
    tx.$count(
      shipmentPhotos,
      and(
        eq(shipmentPhotos.id, id),
        eq(shipmentPhotos.shipmentId, row.id),
        eq(shipmentPhotos.courierId, courier.id),
      ),
    ),
  );
  if (!isHis) throw photoUsed();
}

export async function shipmentPhotosOf(tx: Tx, shipmentId: number) {
  const rows = await tx
    .select({ id: photos.id, takenAt: photos.takenAt, sentAt: shipmentPhotos.createdAt })
    .from(shipmentPhotos)
    .leftJoin(photos, eq(photos.id, shipmentPhotos.photoId))
    .where(
      and(
        eq(shipmentPhotos.shipmentId, shipmentId),
        isNull(photos.removedAt),
        // صُورت عند التاجر قبل أن تخرج إلى الزبون
        notExists(tx.select().from(pickupChecks).where(eq(pickupChecks.photo, shipmentPhotos.id))),
      ),
    )
    .orderBy(asc(shipmentPhotos.createdAt));
  return rows.map(({ id, takenAt, sentAt }) => ({
    id,
    takenAt: takenAt?.toISOString() ?? null,
    sentAt: sentAt.toISOString(),
  }));
}

interface Sent {
  id: string;
  number: string;
  takenAt: string;
  bytes: Buffer;
}

export class ShipmentPhotosService {
  readonly #db: Db;
  readonly #store: FileStore;

  constructor(db: Db, store: FileStore) {
    this.#db = db;
    this.#store = store;
  }

  /** بعد التسليم قد لا يرى المندوب الشحنة، فتُقرأ بصلاحية النظام: كانت معه هو */
  async receive(courier: Actor, { id, number, takenAt, bytes }: Sent): Promise<Photo> {
    const hash = photoHash(bytes);
    const before = await this.#db.asActor(courier, async (tx) => {
      const { known } = await placeFor(tx, courier, { id, number, hash });
      if (!known) await assertCourierRoom(tx, courier.id);
      return known;
    });
    if (before) return photoOf(before);
    const files = await keepPhoto(this.#store, bytes);
    return this.#db.asActor(courier, async (tx) => {
      const { known, shipment } = await placeFor(tx, courier, { id, number, hash });
      if (known) return photoOf(known);
      return elevated(tx, async () => {
        const [photo] = await tx
          .insert(photos)
          .values({
            ...{ merchantId: shipment.merchantId, userId: courier.id, hash, ...files },
            takenAt: new Date(Math.min(Date.parse(takenAt), Date.now())),
          })
          .returning();
        if (!photo) throw notFound("الصورة");
        await tx
          .insert(shipmentPhotos)
          .values({ id, shipmentId: shipment.id, courierId: courier.id, photoId: photo.id })
          .onConflictDoUpdate({
            target: shipmentPhotos.id,
            set: { photoId: photo.id },
            setWhere: isNull(shipmentPhotos.photoId),
          });
        await photoArrived(tx, shipment.id, id);
        return photoOf(photo);
      });
    });
  }
}

/** الشحنة التي صُورت لها، والصورة نفسها إذا وصلت من قبل. يقفل الشحنة، فلا تُحفظ مرتين معاً */
function placeFor(
  tx: Tx,
  courier: Actor,
  { id, number, hash }: Pick<Sent, "id" | "number"> & { hash: string },
) {
  return elevated(tx, async () => {
    const [shipment] = await tx
      .select({
        id: shipments.id,
        merchantId: shipments.merchantId,
        courierId: shipments.courierId,
      })
      .from(shipments)
      .where(eq(shipments.number, number))
      .for("no key update");
    // الجواب نفسه لرقم لا وجود له، فلا يُعرف منه ما في الفروع الأخرى
    if (!shipment) throw notHis();
    const same = await tx
      .select({ of: shipmentPhotos.id, shipmentId: shipmentPhotos.shipmentId, photo: photos })
      .from(photos)
      .innerJoin(shipmentPhotos, eq(shipmentPhotos.photoId, photos.id))
      .where(and(eq(photos.userId, courier.id), eq(photos.hash, hash)));
    const known = same.find((row) => row.of === id);
    if (known) return { shipment, known: known.photo };
    if (same.length > 0) {
      throw photoUsed();
    }
    const [awaited] = await tx
      .select({ courierId: shipmentPhotos.courierId })
      .from(shipmentPhotos)
      .where(and(inArray(shipmentPhotos.id, [id]), eq(shipmentPhotos.shipmentId, shipment.id)));
    if ((awaited?.courierId ?? shipment.courierId) !== courier.id) {
      throw notHis();
    }
    return { shipment, known: undefined };
  });
}

const notHis = () => new AppError(409, "not_holder", "لم تكن هذه الشحنة معك");
const photoUsed = () => new AppError(409, "photo_used", "هذه الصورة لشحنة أخرى. صوّر هذه الشحنة");
