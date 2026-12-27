/** قائمة التسليم: ما فيها، ومتى تنتهي، وانتقال العهدة بتأكيد الشركة */
import type { CarrierBatch, CarrierBatchParcel } from "@dahab/shared";
import { and, asc, eq, inArray, isNull, ne, type SQL } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, carrierBatches, carrierParcels, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import {
  BATCH_LOCK,
  type BatchRow,
  type CarrierRecord,
  carriersOf,
  isWaiting,
  lockParcel,
  type ParcelRow,
  saveParcel,
  saveTheirNumber,
} from "./carrier-file.ts";

interface Confirmed {
  carrier: CarrierRecord;
  parcel: ParcelRow;
  row: ShipmentRow;
  by: Actor | null;
  /** من أكد من الشركة. null إذا أكد نظامها */
  name: string | null;
}

/** قبل هذه اللحظة هي بعهدتنا، وبعدها بعهدتها */
export async function confirmParcel(
  tx: Tx,
  operations: OperationsService,
  { carrier, parcel, row, by, name }: Confirmed,
): Promise<ShipmentRow> {
  const taken = await operations.giveToCarrier(tx, by, row, {
    ...{ id: carrier.merchantId, name: carrier.name, number: parcel.number },
  });
  const now = new Date();
  await saveParcel(tx, parcel.id, {
    ...{ status: "held", confirmedAt: now, heardAt: now },
    confirmedByName: name ?? carrier.name,
  });
  await endIfDone(tx, parcel.batchId);
  return taken;
}

export const notWaiting = () =>
  new AppError(409, "not_waiting", "بعضها أُكد أو أُخرج من القائمة. حدّث الصفحة");

/** تبقى على رفها. وإن كان نظام الشركة قد أخذها يُلغيها عنده */
export async function dropParcel(tx: Tx, id: number): Promise<void> {
  const { parcel, row } = await lockParcel(tx, id);
  if (!isWaiting(parcel)) throw notWaiting();
  const now = new Date();
  await saveParcel(tx, id, {
    ...{ status: "removed", endedAt: now, tries: 0 },
    nextTryAt: parcel.number === null ? null : now,
  });
  await saveTheirNumber(tx, row.id, null);
}

/** لا تنتظر القائمة أحداً: أُكد كل ما فيها، أو أُعيد إلى الرف */
export async function endIfDone(tx: Tx, batchId: number): Promise<void> {
  await elevated(tx, async () => {
    const inBatch = eq(carrierParcels.batchId, batchId);
    const waiting = await tx.$count(
      carrierParcels,
      and(inBatch, eq(carrierParcels.status, "given")),
    );
    if (waiting > 0) return;
    const taken = await tx.$count(
      carrierParcels,
      and(inBatch, ne(carrierParcels.status, "removed")),
    );
    await tx
      .update(carrierBatches)
      .set({ status: taken > 0 ? "done" : "cancelled", endedAt: new Date() })
      .where(and(eq(carrierBatches.id, batchId), eq(carrierBatches.status, "given")));
  });
}

const PARCEL = {
  batchId: carrierParcels.batchId,
  number: shipments.number,
  recipientName: shipments.recipientName,
  areaName: areas.name,
  codAmount: shipments.codAmount,
  status: carrierParcels.status,
  theirNumber: carrierParcels.number,
  sendError: carrierParcels.sendError,
};

export const parcelsWhere = (
  tx: Tx,
  where: SQL | undefined,
): Promise<(CarrierBatchParcel & { batchId: number })[]> =>
  tx
    .select(PARCEL)
    .from(carrierParcels)
    .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    // ما رجع من التسليم خرج داخل أصله، ولم يُسلَّم في القائمة
    .where(and(where, isNull(shipments.splitFromId)))
    .orderBy(asc(carrierParcels.id));

export const parcelsIn = async (tx: Tx, batchIds: number[]) =>
  batchIds.length === 0
    ? []
    : parcelsWhere(
        tx,
        and(inArray(carrierParcels.batchId, batchIds), ne(carrierParcels.status, "removed")),
      );

/** كما يراها فرعها. القائمة أصغر من أن تُقسم صفحات */
export async function viewBatches(
  tx: Tx,
  actor: Actor,
  where: ReturnType<typeof and>,
): Promise<CarrierBatch[]> {
  const rows = await tx
    .select({ batch: carrierBatches, branchName: branchNameOf(carrierBatches.branchId) })
    .from(carrierBatches)
    .where(and(where, inBranches(actor, carrierBatches.branchId)))
    .orderBy(asc(carrierBatches.id));
  const parcels = await parcelsIn(
    tx,
    rows.map(({ batch }) => batch.id),
  );
  const carriers = await carriersOf(
    tx,
    rows.map(({ batch }) => batch.carrierId),
  );
  const names = new Map(carriers.map(({ merchantId, name }) => [merchantId, name]));
  return rows.map(({ batch, branchName }) => ({
    ...{ id: batch.id, carrierId: batch.carrierId, branchId: batch.branchId, branchName },
    carrierName: names.get(batch.carrierId) ?? "",
    ...{ status: batch.status, openedByName: batch.openedByName },
    openedAt: batch.openedAt.toISOString(),
    givenAt: batch.givenAt?.toISOString() ?? null,
    receiverName: batch.receiverName,
    parcels: parcels
      .filter(({ batchId }) => batchId === batch.id)
      .map(({ batchId: _, ...parcel }) => parcel),
  }));
}

export async function viewBatch(tx: Tx, actor: Actor, id: number): Promise<CarrierBatch> {
  const [batch] = await viewBatches(tx, actor, eq(carrierBatches.id, id));
  if (!batch) throw notFound("القائمة");
  return batch;
}

export async function lockBatch(tx: Tx, actor: Actor, id: number): Promise<BatchRow> {
  const [batch] = await elevated(tx, () =>
    tx
      .select()
      .from(carrierBatches)
      .where(and(eq(carrierBatches.id, id), inBranches(actor, carrierBatches.branchId)))
      .for(BATCH_LOCK),
  );
  if (!batch) throw notFound("القائمة");
  return batch;
}
