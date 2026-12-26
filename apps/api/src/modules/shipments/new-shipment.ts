/** إضافة شحنة: من أين تخرج، وكم أجرتها. الطريق نفسه من لوحتنا ومن تطبيق التاجر */
import { type shipmentCreateBody, shipmentNumber } from "@dahab/shared";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { areas, branches, merchants, shipments, stores } from "../../db/schema/index.ts";
import { newTrackingToken } from "../../lib/crypto.ts";
import { invalidField } from "../../lib/errors.ts";
import { priceShipment } from "../prices/pricing.ts";
import { recordEvent, type ShipmentRow } from "./shipment-row.ts";

export interface Sender {
  merchantId: number;
  merchantName: string;
  storeId: number | null;
  storeName: string | null;
  /** قائمة أسعاره لحظة الإنشاء */
  priceListId: number | null;
  originBranchId: number;
}

/** التاجر ومتجره وفرع المصدر. visible ما يراه من يطلب من التجار */
export async function senderOf(
  tx: Tx,
  visible: SQL | undefined,
  { merchantId, storeId }: { merchantId: number; storeId: number | null },
): Promise<Sender> {
  const [merchant] = await tx
    .select()
    .from(merchants)
    .where(and(eq(merchants.id, merchantId), visible));
  if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");
  if (!merchant.isActive) throw invalidField("merchantId", "التاجر متوقف");
  const sender = { merchantId, merchantName: merchant.name, priceListId: merchant.priceListId };
  const active = await tx
    .select()
    .from(stores)
    .where(and(eq(stores.merchantId, merchantId), stores.isActive));
  if (storeId === null) {
    if (active.length > 0) throw invalidField("storeId", "اختر المتجر");
    return { ...sender, storeId, storeName: null, originBranchId: merchant.branchId };
  }
  const store = active.find((s) => s.id === storeId);
  if (!store) throw invalidField("storeId", "المتجر غير موجود أو متوقف");
  return { ...sender, storeId, storeName: store.name, originBranchId: store.branchId };
}

/** منطقتها وفرع توصيلها وأجرتها. governorate تكون null في المعاينة */
export async function placeOf(
  tx: Tx,
  sender: Pick<Sender, "merchantId" | "storeId" | "priceListId" | "originBranchId">,
  areaId: number,
  governorate: string | null,
  at: Date,
) {
  const [area] = await tx.select().from(areas).where(eq(areas.id, areaId));
  if (!area?.isActive) throw invalidField("areaId", "المنطقة غير موجودة");
  if (governorate !== null && area.governorate !== governorate) {
    throw invalidField("areaId", "المنطقة ليست من هذه المحافظة");
  }
  const { merchantId, storeId, priceListId, originBranchId } = sender;
  await assertOneIsHere(tx, originBranchId, area.branchId);
  const priced = await priceShipment(tx, {
    ...{ merchantId, storeId, priceListId, originBranchId },
    area,
    at,
  });
  return { ...priced, areaId, destinationBranchId: area.branchId };
}

/** شحنة بين فرعين لم ينتقلا تبقى كلها في نظامهما القديم */
async function assertOneIsHere(tx: Tx, from: number, to: number): Promise<void> {
  const waiting = await elevated(tx, () =>
    tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(inArray(branches.id, [from, to]), branches.isHandoverOnly)),
  );
  if (waiting.length === new Set([from, to]).size) {
    throw invalidField("areaId", "الفرعان لم ينتقلا بعد. تُسجل هذه الشحنة في نظامهما القديم");
  }
}

export type NewFields = Omit<
  z.output<typeof shipmentCreateBody>,
  "requestId" | "merchantId" | "storeId"
> & {
  /** اسم المنطقة كما كتبه نظام التاجر، إذا لم نعرفها */
  areaText?: string | null;
};
/** أحدهما فقط: موظف عندنا، أو موظف التاجر */
interface Creator {
  actorId?: string;
  memberId?: number;
  actorName: string;
  branchId: number | null;
}

export async function insertShipment(
  tx: Tx,
  sender: Sender,
  fields: NewFields,
  { branchId, ...by }: Creator,
): Promise<ShipmentRow> {
  const createdAt = new Date();
  const placed =
    fields.areaId === null
      ? {}
      : await placeOf(tx, sender, fields.areaId, fields.governorate, createdAt);
  const sequence = await tx.execute<{ n: string }>(sql`select nextval('shipment_number_seq') as n`);
  const row = onlyRow(
    await tx
      .insert(shipments)
      .values({
        ...fields,
        ...placed,
        ...sender,
        number: shipmentNumber(Number(onlyRow(sequence.rows).n)),
        trackingToken: newTrackingToken(),
        currentBranchId: sender.originBranchId,
        createdByMember: by.memberId ?? null,
        createdAt,
        statusChangedAt: createdAt,
      })
      .returning(),
  );
  await recordEvent(tx, row, {
    ...by,
    at: createdAt,
    type: "create",
    branchId: branchId ?? row.originBranchId,
  });
  return row;
}
