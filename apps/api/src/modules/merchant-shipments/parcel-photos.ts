/** التاجر يصوّر الطرد قبل أن يسلّمه لنا. اختياري، ويحسم الخلاف إذا وصل تالفاً أو ناقصاً */
import { PHOTO_LIMITS, type Photo } from "@dahab/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { parcelPhotos, photos, shipments } from "../../db/schema/index.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { assertRoom, isParcelPhoto } from "../photos/photo-files.ts";
import { photoOf } from "../photos/photo-links.ts";
import type { PhotoPurpose } from "../photos/photos.service.ts";
import { SHIPMENT_LOCK } from "../shipments/shipment-row.ts";

export async function parcelPhotosOf(tx: Tx, shipmentId: number): Promise<Photo[]> {
  const rows = await tx
    .select({ id: photos.id, takenAt: photos.takenAt, sentAt: photos.sentAt })
    .from(parcelPhotos)
    .innerJoin(photos, eq(photos.id, parcelPhotos.photoId))
    .where(and(eq(parcelPhotos.shipmentId, shipmentId), isNull(photos.removedAt)))
    .orderBy(asc(photos.id));
  return rows.map(photoOf);
}

const isCancelled = eq(shipments.status, "cancelled");

/** بعد أن نستلمها لا تُضاف صورة، فلا تثبت كيف سُلّمت */
export function ofParcel(member: Member, number: string): PhotoPurpose {
  const lock = async (tx: Tx): Promise<number> => {
    const mine = and(eq(shipments.number, number), shipmentsOfMember(member));
    const [row] = await tx
      .select({ id: shipments.id, status: shipments.status })
      .from(shipments)
      .where(mine)
      .for(SHIPMENT_LOCK);
    if (row?.status === "new") return row.id;
    if ((await tx.$count(shipments, mine)) === 0) throw notFound("الشحنة");
    if (row === undefined && (await tx.$count(shipments, and(mine, isCancelled))) > 0) {
      throw new AppError(409, "already_final", "أُلغيت هذه الشحنة، فلا تُضاف إليها صورة");
    }
    throw new AppError(409, "already_picked_up", "استلمنا هذه الشحنة، فلا تُضاف إليها صورة");
  };
  const assertFew = async (tx: Tx, shipmentId: number) => {
    const taken = await tx.$count(parcelPhotos, eq(parcelPhotos.shipmentId, shipmentId));
    if (taken < PHOTO_LIMITS.perParcel) return;
    throw new AppError(409, "enough_photos", `تكفي ${PHOTO_LIMITS.perParcel} صور لهذه الشحنة`);
  };
  return {
    check: async (tx) => {
      await assertFew(tx, await lock(tx));
      await assertRoom(tx, isParcelPhoto(member), PHOTO_LIMITS.perParcelDay);
    },
    link: async (tx, photoId) => {
      const shipmentId = await lock(tx);
      const [known] = await tx.select().from(parcelPhotos).where(eq(parcelPhotos.photoId, photoId));
      if (known?.shipmentId === shipmentId) return;
      if (known) throw invalidField("photo", "هذه صورة شحنة أخرى. صوّر هذه وحدها");
      await assertFew(tx, shipmentId);
      await tx.insert(parcelPhotos).values({ photoId, shipmentId });
    },
  };
}
