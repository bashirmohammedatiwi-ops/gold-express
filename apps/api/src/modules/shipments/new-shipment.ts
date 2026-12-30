/** إضافة شحنة: من أين تخرج، وكم أجرتها. الطريق نفسه من لوحتنا ومن تطبيق التاجر */
import { type EntrySource, type shipmentCreateBody, shipmentNumber } from "@dahab/shared";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { areas, branches, carriers, merchants, shipments, stores } from "../../db/schema/index.ts";
import { newTrackingToken } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { isServed, NOT_SERVED } from "../areas/open-areas.ts";
import { priceShipment } from "../prices/pricing.ts";
import type { OrderPlace } from "./order-parcels.ts";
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

export function assertExpectedOrigin(
  sender: Pick<Sender, "originBranchId">,
  expectedOriginBranchId?: number,
) {
  if (expectedOriginBranchId !== undefined && expectedOriginBranchId !== sender.originBranchId) {
    throw new AppError(409, "origin_changed", "تغيّر فرع المنشأ. راجع الفرع الجديد قبل حفظ الوصل.");
  }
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

type PlacedFrom = Pick<Sender, "merchantId" | "storeId" | "priceListId" | "originBranchId"> & {
  /** لشحنة موجودة تتغير منطقتها. وجهتها الحالية تبقى مقبولة ولو توقف فرعها عن الجديد */
  destinationBranchId?: number | null;
  status?: ShipmentRow["status"];
};

/** منطقتها وفرع توصيلها وأجرتها. governorate تكون null في المعاينة */
export async function placeOf(
  tx: Tx,
  sender: PlacedFrom,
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
  await assertRoute(tx, sender, area);
  const priced = await priceShipment(tx, {
    ...{ merchantId, storeId, priceListId, originBranchId },
    area,
    at,
  });
  return { ...priced, areaId, destinationBranchId: area.branchId };
}

/** السبب في فرعه لا في المنطقة التي اختارها، فلا يُكتب على حقلها */
const originClosed = (message: string) => new AppError(422, "origin_not_accepting", message);

/** الفرعان يستقبلان شحنة جديدة، وأحدهما على الأقل يعمل هنا. غير ذلك تبقى الشحنة في النظام القديم */
async function assertRoute(
  tx: Tx,
  from: PlacedFrom,
  { id: areaId, branchId: to }: { id: number; branchId: number },
): Promise<void> {
  const ends = await elevated(tx, () =>
    tx
      .select({
        id: branches.id,
        isOpen: branches.isOpen,
        isActive: branches.isActive,
        stage: branches.stage,
      })
      .from(branches)
      .where(inArray(branches.id, [from.originBranchId, to]))
      // القفل الذي يأخذه الإدراج نفسه بعد قليل. من يغلق الفرع ينتظره، ومن بدأ بعده يراه مغلقاً
      .for("key share"),
  );
  const find = (id: number) => ends.find((one) => one.id === id);
  const isNew = from.destinationBranchId === undefined;
  if (isNew) assertSends(find(from.originBranchId));
  const isPlaced = from.destinationBranchId === to || mayReceive(find(to), from);
  if (!isPlaced && !(await isByCarrier(tx, from.merchantId, areaId))) {
    throw invalidField("areaId", NOT_SERVED);
  }
  if (ends.every(({ stage }) => stage === "handover")) {
    throw originClosed("الفرعان لم ينتقلا بعد. تُسجل هذه الشحنة في نظامهما القديم");
  }
}

type End = Pick<typeof branches.$inferSelect, "isOpen" | "isActive" | "stage">;

function assertSends(origin: Pick<End, "isOpen"> | undefined): void {
  if (!origin?.isOpen) throw originClosed("الفرع الذي تخرج منه لا يستقبل شحنات جديدة الآن");
}

/** شحنة استلمناها ولم تُعرف منطقتها تكتمل، ولو أوقف فرعها الجديد بعد ذلك */
function mayReceive(to: End | undefined, { destinationBranchId, status = "new" }: PlacedFrom) {
  if (!to) return false;
  const isHeld = destinationBranchId === null && status !== "new";
  return to.isOpen || (isHeld && to.isActive && to.stage !== "not_started");
}

/** لا فرع لنا فيها، وتوصل إليها شركة. ما أرسلته إلينا شركة لا يُحول إلى أخرى */
const isByCarrier = (tx: Tx, merchantId: number, areaId: number): Promise<boolean> =>
  elevated(tx, async () => {
    const isFromCarrier = eq(carriers.merchantId, merchantId);
    if ((await tx.$count(carriers, isFromCarrier)) > 0) return false;
    return (await tx.$count(areas, and(eq(areas.id, areaId), isServed))) > 0;
  });

/** منطقتها لم تُعرف بعد. يُفحص فرعها وحده، والذي لم ينتقل لا يُدخل شحنة لا نعرف وجهتها */
async function assertOrigin(tx: Tx, branchId: number): Promise<void> {
  const [origin] = await elevated(tx, () =>
    tx
      .select({ isOpen: branches.isOpen, stage: branches.stage })
      .from(branches)
      .where(eq(branches.id, branchId))
      .for("key share"),
  );
  assertSends(origin);
  if (origin?.stage === "handover") {
    throw originClosed("هذا الفرع لم ينتقل بعد، فلا تُسجل شحنته قبل أن تُعرف منطقتها");
  }
}

export type NewFields = Omit<
  z.output<typeof shipmentCreateBody>,
  "requestId" | "merchantId" | "storeId" | "photoIds" | "internalNote" | "moreParcels"
> & {
  /** اسم المنطقة كما كتبه نظام التاجر، إذا لم نعرفها */
  areaText?: string | null;
};
/** أحدهما فقط: موظف عندنا، أو موظف التاجر */
export interface Creator {
  actorId?: string;
  memberId?: number;
  actorName: string;
  branchId: number | null;
  /** إذا لم يكتبها بيده في شاشاتنا أو شاشاته. منه يُعرف في التقارير من أين تدخل الشحنات */
  source?: Extract<EntrySource, "excel" | "link">;
}

export async function insertShipment(
  tx: Tx,
  sender: Sender,
  fields: NewFields,
  { branchId, source, ...by }: Creator,
  order?: OrderPlace,
  reservedNumber?: string,
): Promise<ShipmentRow> {
  const createdAt = new Date();
  if (fields.areaId === null) await assertOrigin(tx, sender.originBranchId);
  const placed =
    fields.areaId === null
      ? {}
      : await placeOf(tx, sender, fields.areaId, fields.governorate, createdAt);
  // الملصق المحجوز أخذ رقمه من التسلسل وقت الطباعة.
  const number = reservedNumber ?? (await nextNumber(tx));
  const row = onlyRow(
    await tx
      .insert(shipments)
      .values({
        ...fields,
        ...placed,
        ...sender,
        number,
        ...(reservedNumber && { labelPrintedAt: createdAt }),
        ...(order && {
          orderNumber: order.number ?? number,
          parcelNo: order.no,
          parcelCount: order.count,
          ...(!order.hasFee && "fee" in placed && { fee: 0, destinationShare: 0 }),
        }),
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
    details: source && { source },
  });
  return row;
}

async function nextNumber(tx: Tx) {
  const sequence = await tx.execute<{ n: string }>(sql`select nextval('shipment_number_seq') as n`);
  return shipmentNumber(Number(onlyRow(sequence.rows).n));
}
