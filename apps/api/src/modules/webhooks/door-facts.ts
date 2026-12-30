/**
 * ما يصل نظام التاجر عمن عند باب زبونه: مندوبنا الذي خرج بالشحنة، وصورة ما سلّمه.
 * الاسم يراه التاجر في تطبيقه من قبل. والهاتف والصورة يفتحهما إعداد في الفرع الذي يوصل.
 */
import { type ApiShipment, isDelivered, type WorkRules } from "@dahab/shared";
import { and, asc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { photos, shipmentPhotos, shipments, users } from "../../db/schema/index.ts";
import { rulesIn } from "../../lib/workplace.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export type DoorFacts = Pick<ApiShipment, "courier" | "delivery_photo_url">;
export const NOTHING_AT_DOOR: DoorFacts = { courier: null, delivery_photo_url: null };

export const photoUrl = (apiOrigin: string, number: string) =>
  `${apiOrigin}/v1/shipments/${number}/photo`;

const isWithCourier = (row: ShipmentRow): boolean =>
  row.status === "out_for_delivery" && row.holderUserId !== null && row.returnDecidedAt === null;

export const mayShare = (rules: WorkRules, what: "courierToStore" | "photoToStore"): boolean =>
  rules[what] === 1;

/** لقائمة كاملة بثلاث قراءات. وما هو في مخزن أو طريق لا يقرأ شيئاً */
export async function doorFactsOf(
  tx: Tx,
  rows: readonly ShipmentRow[],
  apiOrigin: string,
): Promise<(row: ShipmentRow) => DoorFacts> {
  const out = rows.filter(isWithCourier);
  const given = rows.filter(({ status }) => isDelivered(status));
  if (out.length + given.length === 0) return () => NOTHING_AT_DOOR;
  return elevated(tx, async () => {
    const rulesAt = await rulesIn(tx, [
      ...new Set([...out, ...given].map(({ currentBranchId }) => currentBranchId)),
    ]);
    const phones = await phonesOf(tx, out);
    const pictures = await deliveryPhotosOf(tx, given);
    return (row) => {
      const rules = rulesAt(row.currentBranchId);
      const phone = mayShare(rules, "courierToStore") && phones.get(row.holderUserId ?? "");
      const hasPhoto = mayShare(rules, "photoToStore") && pictures.has(row.id);
      return {
        courier: isWithCourier(row) ? { name: row.holderName ?? "", phone: phone || null } : null,
        delivery_photo_url: hasPhoto ? photoUrl(apiOrigin, row.number) : null,
      };
    };
  });
}

/** ملف صورة التسليم. null إذا لا صورة، أو لم يصل ملفها، أو لا تُعطى للمتاجر */
export const deliveryPhotoFile = (tx: Tx, row: ShipmentRow): Promise<string | null> =>
  elevated(tx, async () => {
    if (!isDelivered(row.status)) return null;
    const rulesAt = await rulesIn(tx, [row.currentBranchId]);
    if (!mayShare(rulesAt(row.currentBranchId), "photoToStore")) return null;
    return (await deliveryPhotosOf(tx, [row])).get(row.id)?.storedAs ?? null;
  });

async function phonesOf(tx: Tx, rows: readonly ShipmentRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap(({ holderUserId }) => holderUserId ?? []))];
  if (ids.length === 0) return new Map();
  const found = await tx
    .select({ id: users.id, phone: users.phone })
    .from(users)
    .where(inArray(users.id, ids));
  return new Map(found.map(({ id, phone }) => [id, phone]));
}

/**
 * آخر ما صوّره من سلّمها في زيارة التسليم نفسها. storedAs يكون null حتى يصل الملف من هاتفه.
 * صور الزيارات السابقة وما صُوّر عند التاجر ليست صورة تسليم.
 */
async function deliveryPhotosOf(
  tx: Tx,
  rows: readonly ShipmentRow[],
): Promise<Map<number, { storedAs: string | null }>> {
  if (rows.length === 0) return new Map();
  const found = await tx
    .select({ shipmentId: shipmentPhotos.shipmentId, storedAs: photos.storedAs })
    .from(shipmentPhotos)
    .innerJoin(shipments, eq(shipments.id, shipmentPhotos.shipmentId))
    .leftJoin(photos, eq(photos.id, shipmentPhotos.photoId))
    .where(
      and(
        inArray(
          shipmentPhotos.shipmentId,
          rows.map(({ id }) => id),
        ),
        eq(shipmentPhotos.courierId, shipments.courierId),
        gte(
          shipmentPhotos.createdAt,
          sql`coalesce(${shipments.listedAt}, ${shipments.wentOutAt}, '-infinity')`,
        ),
        or(isNull(shipmentPhotos.photoId), isNull(photos.removedAt)),
      ),
    )
    .orderBy(asc(shipmentPhotos.createdAt));
  // Map يحفظ آخر قيمة للمفتاح، وهي الأحدث
  return new Map(found.map(({ shipmentId, storedAs }) => [shipmentId, { storedAs }]));
}
