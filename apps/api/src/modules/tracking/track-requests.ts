/** ما يطلبه الزبون قبل وصول شحنته: يرسل موقعه، ويختار يوماً غير موعده */
import {
  type ApiLocation,
  changeWay,
  FINAL_STATUSES,
  type TrackDayBody,
  type TrackPlaceBody,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipmentChanges, trackingLinks } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { ShipmentListener } from "../../lib/events.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { situationOf } from "../changes/change-facts.ts";
import { tellSupport } from "../changes/change-file.ts";
import type { ChangeWriter } from "../changes/change-writer.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { daysToChoose } from "./track-view.ts";
import { signerOf } from "./tracked.ts";

/** من يحمل الرابط يستطيع أن يختار، والمندوب يحمله. فلا يُكتب كاتصال مع الزبون */
const FROM_PAGE = "اختير من صفحة التتبع";

const moved = () => new AppError(409, "shipment_moved", "تغيّرت حال الشحنة. حدّث الصفحة");

/** آخر موقع أرسله هو ما يراه المندوب */
export async function savePlace(
  tx: Tx,
  row: ShipmentRow,
  { lat, lng, accuracy }: TrackPlaceBody,
): Promise<void> {
  const isOnWay = !FINAL_STATUSES.includes(row.status) && row.status !== "new";
  if (!isOnWay || row.direction === "return" || row.returnDecidedAt) throw moved();
  const place = {
    ...{ lat, lng, accuracy: Math.round(accuracy), placedAt: new Date() },
    fromMerchant: false,
  };
  await tx
    .insert(trackingLinks)
    .values({ shipmentId: row.id, ...place })
    .onConflictDoUpdate({ target: trackingLinks.shipmentId, set: place });
}

/** ما عرفه التاجر عند إنشائها. للمندوب وحده، ويُحذف مع غيره بعد مدته */
export async function placeFromMerchant(
  tx: Tx,
  rows: readonly Pick<ShipmentRow, "id">[],
  { lat, lng }: ApiLocation,
): Promise<void> {
  const place = { lat, lng, accuracy: 0, placedAt: new Date(), fromMerchant: true };
  await elevated(tx, () =>
    tx.insert(trackingLinks).values(rows.map(({ id }) => ({ shipmentId: id, ...place }))),
  );
}

/** عنوان جديد ليس في الموقع القديم. وتحديد منطقة لم تُعرف ليس انتقالاً */
export const forgetMerchantPlace: ShipmentListener = async (tx, { before, after }) => {
  if (!before) return;
  const isElsewhere =
    before.address !== after.address ||
    before.governorate !== after.governorate ||
    (before.areaId !== null && before.areaId !== after.areaId);
  if (!isElsewhere) return;
  const his = and(eq(trackingLinks.shipmentId, after.id), trackingLinks.fromMerchant);
  const nowhere = { lat: null, lng: null, accuracy: null, placedAt: null, fromMerchant: false };
  await elevated(tx, () => tx.update(trackingLinks).set(nowhere).where(his));
};

/** يومه يحل محل ما كتبه غيره. وما فوق حد التغيير يصل المتابعة لتقرره */
export async function chooseDay(
  tx: Tx,
  writer: ChangeWriter,
  row: ShipmentRow,
  { requestId, day }: TrackDayBody,
): Promise<void> {
  const sent = await tx.$count(shipmentChanges, eq(shipmentChanges.requestId, requestId));
  if (sent > 0) return;
  const situation = await situationOf(tx, row);
  const place = await workplaceOf(tx, row.destinationBranchId ?? row.currentBranchId);
  const { way, why } = changeWay("date", { ...situation.facts, isCustomersDate: false });
  if (way === "no" || row.status === "new") throw moved();
  if (!daysToChoose(situation, place, row.postponedTo).includes(day)) {
    throw invalidField("day", "هذا اليوم لم يعد متاحاً. اختر غيره");
  }
  const customer = signerOf(row);
  const wanted = { asker: "customer", kind: "date", value: day, reason: FROM_PAGE } as const;
  const change = { ...wanted, requestId, before: row.postponedTo };
  if (way === "now") {
    const after = await writer.apply(tx, { customer }, row, wanted);
    await writer.record(tx, { customer }, row, change, after);
    return;
  }
  const saved = await writer.record(tx, { customer }, row, change);
  await tellSupport(tx, row, saved, {
    why: `طلبه الزبون من صفحته. ${why}`,
    actor: null,
    from: { channel: "customer_page", name: null, requestId },
  });
}
