/**
 * دخول شحنات الدفعة: كل واحدة حيث مُسحت، أو حيث يقول الملف ومعها قضية فقدان. لا يصدر عنها حدث،
 * فلا يصل إشعار لزبون ولا لنظام تاجر، ولا تُحسب في إنشاءات اليوم. ما كان منها مع مندوب يُحسب من خروجه.
 */
import type { OpeningPlace } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import {
  movedShipments,
  openingScans,
  shipmentEvents,
  shipments,
  tripShipments,
  trips,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { openShipmentCase } from "../cases/shipment-cases.ts";
import { countListed } from "../dashboard/branch-days.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import type { Checked, MovedShipment } from "./opening-check.ts";
import type { OpeningRecord } from "./opening-rows.ts";

/** أعمدة الشحنة كثيرة، ولكل استعلام حد من القيم */
const AT_ONCE = 500;
const ARRIVES_IN_MS = 24 * 3_600_000;

interface Entering {
  opening: OpeningRecord;
  actor: Actor;
  at: Date;
}
type ScanRow = typeof openingScans.$inferSelect;

export async function enterShipments(
  tx: Tx,
  { opening, actor, at }: Entering,
  { shipments: moved, rows }: Checked,
): Promise<{ entered: number; missing: number }> {
  const scans = new Map(
    (await tx.select().from(openingScans).where(eq(openingScans.openingId, opening.id))).map(
      (scan) => [scan.code, scan],
    ),
  );
  const paidBefore = new Set(rows.disputes.flatMap(({ fields }) => fields.oldNumber ?? []));
  const placed = moved.map((one) => {
    const scan = scans.get(one.row.fields.oldNumber);
    return { one, scan, isRoad: !scan && one.row.fields.place.at === "road" };
  });
  const tripOf = await openTrips(
    tx,
    { opening, actor, at },
    placed.flatMap(({ one, isRoad }) => (isRoad ? [one] : [])),
  );
  let missing = 0;
  for (let from = 0; from < placed.length; from += AT_ONCE) {
    const part = placed.slice(from, from + AT_ONCE);
    const entered = await tx
      .insert(shipments)
      .values(
        part.map(({ one, scan, isRoad }) => ({
          ...valuesOf(one, at),
          ...(isRoad ? onRoad(one, tripOf(one)) : inPlace(one, scan, at)),
        })),
      )
      .returning();
    const byNumber = new Map(entered.map((row) => [row.number, row]));
    const rowOf = ({ row }: MovedShipment): ShipmentRow => {
      const known = byNumber.get(row.number ?? "");
      if (!known) throw new Error(`opening ${opening.id} lost ${row.number} while entering it`);
      return known;
    };
    await tx.insert(shipmentEvents).values(
      part.map(({ one, scan }) => {
        const { id, status, currentBranchId } = rowOf(one);
        return {
          ...{ shipmentId: id, status, at, type: "create" as const, branchId: currentBranchId },
          ...{ actorId: actor.id, actorName: actor.fullName, note: storyOf(one, scan) },
          details: { source: "moved" },
        };
      }),
    );
    await tx.insert(movedShipments).values(
      part.map(({ one }) => ({
        shipmentId: rowOf(one).id,
        openingId: opening.id,
        returnFeeCharged: one.row.fields.returnFeeCharged,
        maybePaid: paidBefore.has(one.row.fields.oldNumber)
          ? "في ملف الفرع أن ثمنها دُفع للتاجر قبل تسليمها، ولم يوقّع على ذلك"
          : null,
      })),
    );
    const loaded = part.filter(({ isRoad }) => isRoad).map(({ one }) => rowOf(one));
    if (loaded.length > 0) {
      await tx
        .insert(tripShipments)
        .values(
          loaded.flatMap(({ id, tripId }) =>
            tripId === null ? [] : [{ tripId, shipmentId: id, loadedAt: at }],
          ),
        );
    }
    // دخلت قوائم مندوبيها الآن، فتُحسب من خروج اليوم كما سيُحسب تسليمها منه
    const listed = entered.filter(({ listedAt }) => listedAt);
    for (const [branchId, { length }] of Map.groupBy(listed, (row) => row.currentBranchId))
      await countListed(tx, at, branchId, length);
    for (const { one, scan, isRoad } of part) {
      if (scan || isRoad) continue;
      missing += 1;
      const note = "في ملف النقل ولم تُمسح ليلته";
      await openShipmentCase(tx, rowOf(one), { kind: "missing", actor, note });
    }
  }
  return { entered: placed.length, missing };
}

function valuesOf(one: MovedShipment, at: Date) {
  const { row, merchant, store, areaId, destinationBranchId, originBranchId } = one;
  const { fields, number, trackingToken } = row;
  if (number === null || trackingToken === null)
    throw new Error(`line ${row.line} has no reserved number`);
  return {
    ...{ number, oldNumber: fields.oldNumber, trackingToken },
    ...{ merchantId: merchant.id, merchantName: merchant.name },
    ...{ storeId: store?.id ?? null, storeName: store?.name ?? null },
    ...{ recipientName: fields.name, recipientPhone: fields.phone },
    ...{ governorate: fields.province, areaId, address: fields.address },
    ...{ codAmount: fields.cash, pieces: fields.pieces, allowOpen: merchant.allowOpen },
    // سلّمها التاجر على هذه الأجرة. وإذا تغيرت منطقتها تُحسب بسعره الجديد
    ...{ fee: fields.fee, feeSource: "old_system" as const, priceListId: merchant.priceListId },
    destinationShare: Math.min(one.destinationShare, fields.fee),
    ...{ originBranchId, destinationBranchId, attempts: fields.visits },
    ...{ createdAt: at, statusChangedAt: at },
  };
}

/** بعد المسح: مع مندوب إذا بقيت عنده، وإلا ففي مخزن الفرع الذي مسحها */
function inPlace(one: MovedShipment, scan: ScanRow | undefined, at: Date) {
  const isReturn = one.row.fields.direction === "return";
  const holder = scan
    ? scan.courierId && { id: scan.courierId, fullName: scan.courierName ?? "" }
    : one.carrier;
  const currentBranchId = scan?.branchId ?? one.currentBranchId;
  if (!holder) {
    return {
      ...{ status: "at_warehouse" as const, holderType: "branch" as const, currentBranchId },
      direction: isReturn ? ("return" as const) : ("forward" as const),
    };
  }
  return {
    ...{ status: "out_for_delivery" as const, holderType: "courier" as const, currentBranchId },
    ...{ holderUserId: holder.id, holderName: holder.fullName },
    ...{ courierId: holder.id, courierName: holder.fullName },
    // خروجه هذا زيارة لم تُسجل نتيجتها بعد
    attempts: one.row.fields.visits + (isReturn ? 0 : 1),
    ...{ wentOutAt: at, listedAt: at, returnDecidedAt: isReturn ? at : null },
  };
}

const onRoad = (one: MovedShipment, trip: { id: number; driver: Driver }) => ({
  ...{ status: "in_transit" as const, holderType: "courier" as const, tripId: trip.id },
  ...{ holderUserId: trip.driver.id, holderName: trip.driver.fullName },
  ...{ currentBranchId: one.currentBranchId, nextBranchId: one.nextBranchId },
  direction: one.row.fields.direction,
});

function storyOf({ row: { fields } }: MovedShipment, scan: ScanRow | undefined): string {
  const born = `أُنشئت في النظام القديم يوم ${fields.createdOn}، ورقمها هناك ${fields.oldNumber}`;
  return scan ? born : `${born}. مكانها في الملف: ${PLACES[fields.place.at]}`;
}
const PLACES: Record<OpeningPlace["at"], string> = {
  warehouse: "المخزن",
  courier: "مع المندوب",
  branch: "فرع آخر",
  road: "في الطريق",
};

interface Driver {
  id: string;
  fullName: string;
}
/** ما بقي في الطريق: رحلة واحدة لكل سائق ووجهة، ويستلمها فرع الوجهة بمسحه المعتاد */
async function openTrips(tx: Tx, { opening, actor, at }: Entering, road: MovedShipment[]) {
  const keyOf = (one: MovedShipment) =>
    [one.currentBranchId, one.nextBranchId, one.carrier?.id].join();
  const known = new Map<string, { id: number; driver: Driver }>();
  for (const one of road) {
    const { carrier, currentBranchId, nextBranchId } = one;
    if (known.has(keyOf(one)) || !carrier || nextBranchId === null) continue;
    const { id } = onlyRow(
      await tx
        .insert(trips)
        .values({
          ...{ fromBranchId: currentBranchId, toBranchId: nextBranchId, status: "on_road" },
          ...{ driverId: carrier.id, driverName: carrier.fullName, openedBy: actor.id },
          ...{ leftAt: at, expectedAt: new Date(at.getTime() + ARRIVES_IN_MS) },
          note: `من النظام القديم، مع نقل الفرع رقم ${opening.id}`,
        })
        .returning({ id: trips.id }),
    );
    known.set(keyOf(one), { id, driver: carrier });
  }
  return (one: MovedShipment) => {
    const trip = known.get(keyOf(one));
    if (!trip) throw new Error(`${one.row.number} is on the road with no trip`);
    return trip;
  };
}
