/**
 * طرد يزيد على شحنة أو طلب محفوظ لم نستلم منه شيئاً. كان من نسي طرداً يلغي الطلب ويكتبه من جديد،
 * أو يكتبه وحده فتؤخذ أجرة ثانية من الزبون نفسه.
 */
import { noMoreParcels, parcelOf } from "@dahab/shared";
import { and, asc, eq, inArray, notExists, or } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { blankLabels, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { isBeingCounted } from "../handovers/handover-items.ts";
import { moveFee, noteFee, type OrderPlace, waitForOrder, written } from "./order-parcels.ts";
import {
  type Author,
  recordEvent,
  SHIPMENT_LOCK,
  type ShipmentRow,
  signedBy,
} from "./shipment-row.ts";

/** ما هو للزبون والطلب، لا للطرد */
export const sameCustomer = (row: ShipmentRow) => ({
  ...{ recipientName: row.recipientName, recipientPhone: row.recipientPhone },
  ...{ recipientPhone2: row.recipientPhone2, reference: row.reference, notes: row.notes },
  ...{ governorate: row.governorate, areaId: row.areaId, areaText: row.areaText },
  ...{ address: row.address, allowOpen: row.allowOpen },
  ...{ channelId: row.channelId, channelName: row.channelName },
  ...{ fragile: row.fragile, parcelSize: row.parcelSize },
});

/** الطلب كله مقفلاً بترتيب أرقامه. القراءة الثانية بعد القفل ترى طرداً أضافه غيره ونحن ننتظره */
async function lockOrder(tx: Tx, { orderNumber, number }: ShipmentRow): Promise<ShipmentRow[]> {
  const first = orderNumber ?? number;
  const read = () =>
    tx
      .select()
      .from(shipments)
      .where(or(eq(shipments.number, first), eq(shipments.orderNumber, first)))
      .orderBy(asc(shipments.id))
      .for(SHIPMENT_LOCK);
  await read();
  return read();
}

/** يزيد عليه طرداً ويكتب العدد الجديد على بقيته. الأجرة كما كانت يوم حُفظ، وعلى أكبرها مبلغاً */
export async function growOrder(
  tx: Tx,
  base: ShipmentRow,
  author: Author,
  insert: (base: ShipmentRow, order: OrderPlace) => Promise<ShipmentRow>,
): Promise<ShipmentRow> {
  await waitForOrder(tx, base.number);
  const all = await elevated(tx, () => lockOrder(tx, base));
  const now = onlyRow(all.filter(({ id }) => id === base.id));
  const refused = noMoreParcels({
    status: now.status,
    parcel: parcelOf(now),
    siblings: all
      .filter(({ id }) => id !== base.id)
      .map(({ parcelNo, status }) => ({ no: parcelNo ?? 1, status })),
  });
  if (refused) throw new AppError(409, "order_closed", refused);
  if (await isBeingCounted(tx, all)) {
    throw new AppError(
      409,
      "in_handover",
      "يعدّ المندوب هذا الطلب الآن. اطلب منه أن يخرجه من العدد، ثم أضف الطرد",
    );
  }
  const number = now.orderNumber ?? now.number;
  const no = Math.max(...all.map(({ parcelNo }) => parcelNo ?? 1)) + 1;
  const standing = await elevated(tx, () => widen(tx, all, { number, count: no }, author));
  const added = await insert(now, { number, no, count: no, hasFee: false });
  return elevated(tx, async () => {
    const { feeSource, agreementId, heldBackAt } = now;
    const row = await written(tx, added.id, { feeSource, agreementId, heldBackAt });
    const bearer = standing.find(({ fee }) => fee);
    if (!bearer || bearer.codAmount >= row.codAmount) return row;
    const moved = await moveFee(tx, bearer, row);
    if (!moved) return row;
    const note = `أجرة الطلب واحدة، وصارت على الطرد ${no} لأن مبلغه أكبر`;
    await noteFee(tx, bearer, moved.from, { at: row.createdAt, note });
    return moved.to;
  });
}

/** «2 من 3» مطبوعة على الملصق، فما طُبع يُطبع من جديد. إلا ملصقاً جاهزاً، فلا عدد عليه */
async function widen(
  tx: Tx,
  rows: readonly ShipmentRow[],
  { number, count }: { number: string; count: number },
  author: Author,
): Promise<ShipmentRow[]> {
  const ids = rows.filter(({ status }) => status === "new").map(({ id }) => id);
  const isReady = tx
    .select({ number: blankLabels.number })
    .from(blankLabels)
    .where(eq(blankLabels.number, shipments.number));
  await tx
    .update(shipments)
    .set({ labelPrintedAt: null })
    .where(and(inArray(shipments.id, ids), notExists(isReady)));
  const at = new Date();
  const wider: ShipmentRow[] = [];
  for (const row of rows) {
    const parcelNo = row.parcelNo ?? 1;
    const now = await written(tx, row.id, { orderNumber: number, parcelNo, parcelCount: count });
    wider.push(now);
    if (now.status !== "new") continue;
    await recordEvent(tx, now, {
      ...{ at, type: "edit", ...signedBy(author, now), note: `أُضيف الطرد ${count} إلى الطلب` },
      details: { before: { parcelCount: row.parcelCount ?? 1 }, after: { parcelCount: count } },
    });
  }
  return wider;
}
