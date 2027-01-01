/** صف الشركة وقفلها، والشحنة التي عندها أو في قائمتها */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  carrierBatches,
  carrierParcels,
  carriers,
  merchants,
  shipments,
} from "../../db/schema/index.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { waitForOrders } from "../shipments/order-parcels.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

export type CarrierRecord = typeof carriers.$inferSelect & { name: string };
export type ParcelRow = typeof carrierParcels.$inferSelect;
export type BatchRow = typeof carrierBatches.$inferSelect;

/** في قائمة، وما زالت بعهدتنا */
export const isWaiting = ({ status }: Pick<ParcelRow, "status">): boolean =>
  status === "listed" || status === "given";

/** التاجر قد لا يراه فرع آخر، فيُقرأ اسمه بصلاحية النظام */
export async function carriersOf(tx: Tx, ids: number[]): Promise<CarrierRecord[]> {
  const rows = await elevated(tx, () =>
    tx
      .select({ carrier: carriers, name: merchants.name })
      .from(carriers)
      .innerJoin(merchants, eq(merchants.id, carriers.merchantId))
      .where(inArray(carriers.merchantId, ids))
      .orderBy(asc(carriers.merchantId)),
  );
  return rows.map(({ carrier, name }) => ({ ...carrier, name }));
}
export async function carrierOf(tx: Tx, id: number): Promise<CarrierRecord> {
  const [carrier] = await carriersOf(tx, [id]);
  if (!carrier) throw notFound("الشركة");
  return carrier;
}

/** قفل واحد لكل ما يغير حسابها أو ما في طريقه إليها، فلا يتجاوز اثنان حدها معاً */
export async function lockCarrier(tx: Tx, id: number): Promise<CarrierRecord> {
  await elevated(tx, () =>
    tx
      .select({ id: carriers.merchantId })
      .from(carriers)
      .where(eq(carriers.merchantId, id))
      .for("update"),
  );
  return carrierOf(tx, id);
}

export const saveCarrier = (tx: Tx, id: number, values: Partial<typeof carriers.$inferInsert>) =>
  elevated(tx, () => tx.update(carriers).set(values).where(eq(carriers.merchantId, id)));

export const isWorking = ({ startedAt, stoppedAt }: CarrierRecord): boolean =>
  startedAt !== null && stoppedAt === null;
export function assertWorking(carrier: CarrierRecord): void {
  if (carrier.startedAt === null) {
    throw new AppError(409, "carrier_setup", "لم يكتمل إعداد هذه الشركة بعد");
  }
  if (carrier.stoppedAt !== null) {
    throw new AppError(409, "carrier_stopped", "أوقفت الإدارة تسليم شحنات جديدة لهذه الشركة");
  }
}

export const saveParcel = (
  tx: Tx,
  id: number,
  values: Partial<typeof carrierParcels.$inferInsert>,
) => elevated(tx, () => tx.update(carrierParcels).set(values).where(eq(carrierParcels.id, id)));

/** رقمها عند الشركة يُمسح عندنا كرقمنا، من يوم وصوله */
export const saveTheirNumber = (tx: Tx, shipmentId: number, carrierNumber: string | null) =>
  elevated(tx, () =>
    tx.update(shipments).set({ carrierNumber }).where(eq(shipments.id, shipmentId)),
  );

/** قائمتها قبل شحناتها. لا يمنع إضافة شحنة إلى القائمة */
export const BATCH_LOCK = "no key update";

/** قبل lockParcel لمن يصل إليه خبر: التسليم يأخذ أجرة الطلب من طرد آخر. راجع waitForOrder */
export const waitForOrderOf = (tx: Tx, parcelId: number) => waitForOrdersOf(tx, [parcelId]);

export async function waitForOrdersOf(tx: Tx, parcelIds: readonly number[]): Promise<void> {
  if (parcelIds.length === 0) return;
  await elevated(tx, async () => {
    const found = await tx
      .select({ number: shipments.number })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(inArray(carrierParcels.id, [...parcelIds]));
    if (found.length > 0) {
      await waitForOrders(
        tx,
        found.map(({ number }) => number),
      );
    }
  });
}

/** قائمتها إن كانت تنتظر فيها، ثم الشحنة، ثم سطرها: بهذا الترتيب دائماً */
export async function lockParcel(
  tx: Tx,
  parcelId: number,
): Promise<{ parcel: ParcelRow; row: ShipmentRow }> {
  return elevated(tx, async () => {
    const [found] = await tx
      .select({
        shipmentId: carrierParcels.shipmentId,
        batchId: carrierParcels.batchId,
        status: carrierParcels.status,
      })
      .from(carrierParcels)
      .where(eq(carrierParcels.id, parcelId));
    if (!found) throw notFound("الشحنة");
    if (isWaiting(found)) {
      await tx
        .select({ id: carrierBatches.id })
        .from(carrierBatches)
        .where(eq(carrierBatches.id, found.batchId))
        .for(BATCH_LOCK);
    }
    const row = onlyRow(
      await tx
        .select()
        .from(shipments)
        .where(eq(shipments.id, found.shipmentId))
        .for(SHIPMENT_LOCK),
    );
    const parcel = onlyRow(
      await tx.select().from(carrierParcels).where(eq(carrierParcels.id, parcelId)).for("update"),
    );
    return { parcel, row };
  });
}

/** آخر مرة مرّت بها الشحنة على شركة. null إذا لم تمر */
export async function parcelOf(tx: Tx, shipmentId: number): Promise<ParcelRow | null> {
  const [parcel] = await elevated(tx, () =>
    tx
      .select()
      .from(carrierParcels)
      .where(
        and(eq(carrierParcels.shipmentId, shipmentId), sql`${carrierParcels.status} <> 'removed'`),
      )
      .for("update"),
  );
  return parcel ?? null;
}
