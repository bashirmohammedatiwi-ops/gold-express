/** قطعة من النظام القديم لم تدخل مع دفعة فرعها: تدخل المخزن الذي هي فيه، برقمها القديم وأجرتها القديمة */
import { type OpeningParcelFields, shipmentNumber } from "@dahab/shared";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  merchantDues,
  merchants,
  movedShipments,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { newTrackingToken } from "../../lib/crypto.ts";
import { invalidField } from "../../lib/errors.ts";
import { placeOf, senderOf } from "../shipments/new-shipment.ts";
import { recordEvent, type ShipmentRow } from "../shipments/shipment-row.ts";

export interface OldParcel extends OpeningParcelFields {
  oldNumber: string;
  merchantId: number;
  cash: number;
  fee: number;
  /** المخزن الذي هي فيه */
  branchId: number;
  openingId: number;
  /** قد يكون ثمنها دُفع من قبل: يتوقف مالها عند تسليمها */
  maybePaid: string | null;
}

/** الرقم القديم فريد بين الشحنات وسطور التجار في كل الفروع */
export async function assertNumberIsFree(tx: Tx, oldNumber: string): Promise<void> {
  const [parcel] = await tx
    .select({ number: shipments.number })
    .from(shipments)
    .where(and(eq(shipments.oldNumber, oldNumber), ne(shipments.status, "cancelled")));
  if (parcel) throw invalidField("oldNumber", `دخلت من قبل، ورقمها عندنا ${parcel.number}`);
  const [due] = await tx
    .select({ merchant: merchants.name })
    .from(merchantDues)
    .innerJoin(merchants, eq(merchants.id, merchantDues.merchantId))
    .where(and(eq(merchantDues.oldNumber, oldNumber), isNull(merchantDues.voidAt)));
  if (due) throw invalidField("oldNumber", `لها سطر في رصيد ${due.merchant} القديم. افتح قضيتها`);
}

export async function enterParcel(
  tx: Tx,
  actor: Pick<Actor, "id" | "fullName">,
  parcel: OldParcel,
): Promise<ShipmentRow> {
  const { merchantId, storeId, areaId, branchId, oldNumber, openingId, cash, fee } = parcel;
  const at = new Date();
  const sender = await senderOf(tx, undefined, { merchantId, storeId });
  const [area] = await tx
    .select({ governorate: areas.governorate })
    .from(areas)
    .where(eq(areas.id, areaId));
  if (!area) throw invalidField("areaId", "المنطقة غير موجودة");
  const { allowOpen } = onlyRow(
    await tx
      .select({ allowOpen: merchants.allowOpen })
      .from(merchants)
      .where(eq(merchants.id, merchantId)),
  );
  const placed = await placeOf(tx, sender, areaId, null, at);
  const { rows } = await tx.execute<{ n: string }>(sql`select nextval('shipment_number_seq') as n`);
  const values: typeof shipments.$inferInsert = {
    ...{ ...sender, ...placed, governorate: area.governorate },
    // سلّمها التاجر على أجرتها القديمة
    ...{ fee, feeSource: "old_system", agreementId: null, codAmount: cash },
    destinationShare: Math.min(placed.destinationShare, fee),
    ...{ number: shipmentNumber(Number(onlyRow(rows).n)), oldNumber },
    allowOpen,
    trackingToken: newTrackingToken(),
    ...{ recipientName: parcel.recipientName, recipientPhone: parcel.recipientPhone },
    ...{ address: parcel.address, pieces: parcel.pieces, attempts: parcel.visits },
    status: "at_warehouse",
    ...{ holderType: "branch", currentBranchId: branchId },
    ...{ createdAt: at, statusChangedAt: at, createdBy: actor.id, source: "old" },
  };
  const row = onlyRow(await tx.insert(shipments).values(values).returning());
  await recordEvent(tx, row, {
    ...{ type: "create", at, actorId: actor.id, actorName: actor.fullName, branchId },
    note: `من النظام القديم، ورقمها هناك ${oldNumber}. لم تدخل مع دفعة فرعها`,
  });
  await tx
    .insert(movedShipments)
    .values({ shipmentId: row.id, openingId, maybePaid: parcel.maybePaid });
  return row;
}
