/** مكان كل تسليم من هاتف المندوب، وهل يكفي إثباته ليُدفع مالها قبل وصول نقدها */
import {
  type DeliveryProof,
  type GeoPoint,
  isPlaceProven,
  isProven,
  metersBetween,
} from "@dahab/shared";
import { and, desc, eq, gte, isNotNull, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { deliveryPlaces, merchantDues } from "../../db/schema/index.ts";
import type { DueProof } from "../../lib/events.ts";
import { rulesAtBranch } from "../../lib/workplace.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import type { DoorProof } from "./proof.ts";

interface Arrival {
  place: GeoPoint | null;
  at: Date;
  door: DoorProof;
}

export async function recordPlace(
  tx: Tx,
  courierId: string,
  row: ShipmentRow,
  { place, at, door }: Arrival,
): Promise<DueProof> {
  const known = place && (await knownPlace(tx, row));
  const meters = place && known ? metersBetween(known, place) : null;
  const hasCode = door.code !== null;
  const values = {
    ...{ courierId, at, phone: row.recipientPhone, areaId: row.areaId },
    ...{ lat: place?.lat ?? null, lng: place?.lng ?? null, meters, hasCode },
  };
  await elevated(tx, () =>
    tx
      .insert(deliveryPlaces)
      .values({ shipmentId: row.id, ...values })
      .onConflictDoUpdate({ target: deliveryPlaces.shipmentId, set: values }),
  );
  // نسجّل الزيارة حتى عند غياب الموقع. لا تُثبت الدفع المبكر مهما كان حد المسافة.
  if (!place) return NOT_PROVEN;
  const rules = await rulesAtBranch(tx, row.currentBranchId);
  if (!isPlaceProven({ place, meters, hasCode }, rules.nearMeters)) return NOT_PROVEN;
  return dueProof(door);
}

const NOT_PROVEN: DueProof = { isProven: false, proofPhoto: null };

/** المال يخرج، فلا يكفي رقم صورة ما زال ملفها في الهاتف. يثبت عندما تصل */
function dueProof({ need, code, photos }: DoorProof): DueProof {
  const asked = need === "none" ? "code_or_photo" : need;
  const hasArrived = photos.some((photo) => photo.hasArrived);
  if (isProven(asked, { code, hasPhoto: hasArrived })) return { isProven: true, proofPhoto: null };
  const [awaited] = photos;
  return awaited && isProven(asked, { code, hasPhoto: true })
    ? { isProven: false, proofPhoto: awaited.id }
    : NOT_PROVEN;
}

/** وصل ملف الصورة التي ينتظرها إثبات تسليم */
export async function photoArrived(tx: Tx, shipmentId: number, photo: string): Promise<void> {
  await elevated(tx, () =>
    tx
      .update(merchantDues)
      .set({ isProven: true })
      .where(
        and(
          eq(merchantDues.shipmentId, shipmentId),
          eq(merchantDues.proofPhoto, photo),
          isNull(merchantDues.voidAt),
        ),
      ),
  );
}

/** التسليم لم يحدث، فمكانه ليس مكان الزبون */
export const forgetPlace = (tx: Tx, shipmentId: number) =>
  elevated(tx, () => tx.delete(deliveryPlaces).where(eq(deliveryPlaces.shipmentId, shipmentId)));

async function knownPlace(tx: Tx, row: ShipmentRow): Promise<GeoPoint | null> {
  if (row.areaId === null) return null;
  const [known] = await elevated(tx, () =>
    tx
      .select({ lat: deliveryPlaces.lat, lng: deliveryPlaces.lng })
      .from(deliveryPlaces)
      .where(
        and(
          eq(deliveryPlaces.phone, row.recipientPhone),
          eq(deliveryPlaces.areaId, row.areaId as number),
          eq(deliveryPlaces.hasCode, true),
          isNotNull(deliveryPlaces.lat),
        ),
      )
      .orderBy(desc(deliveryPlaces.at))
      .limit(1),
  );
  return placeOf(known);
}

export const placeOf = (
  row: { lat: number | null; lng: number | null } | undefined,
): GeoPoint | null =>
  row && row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null;

/** تسليمات المندوب في يومه هذا بلا موقع */
export const withoutPlace = (tx: Tx, courierId: string, day: string): Promise<number> =>
  elevated(tx, () =>
    tx.$count(
      deliveryPlaces,
      and(
        eq(deliveryPlaces.courierId, courierId),
        gte(deliveryPlaces.at, new Date(`${day}T00:00:00+03:00`)),
        isNull(deliveryPlaces.lat),
      ),
    ),
  );

/** null لما لم يُسلَّم من هاتف المندوب. من يناديها فحص أن القارئ يرى الشحنة */
export async function viewPlace(tx: Tx, row: ShipmentRow): Promise<DeliveryProof["delivered"]> {
  const [kept] = await elevated(tx, () =>
    tx.select().from(deliveryPlaces).where(eq(deliveryPlaces.shipmentId, row.id)),
  );
  if (!kept) return null;
  const { meters } = kept;
  const isFar =
    meters !== null && meters > (await rulesAtBranch(tx, row.currentBranchId)).nearMeters;
  return { place: placeOf(kept), meters, isFar };
}
