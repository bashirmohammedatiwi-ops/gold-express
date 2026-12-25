/** ما تقبله الرحلة من الشحنات، ومتى */
import { targetBranch } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { bags, trips } from "../../db/schema/index.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { OperationInput } from "../shipments/operation-effects.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export type TripRow = typeof trips.$inferSelect;

const found = ([trip]: TripRow[]): TripRow => {
  if (!trip) throw notFound("الرحلة");
  return trip;
};

/** لمن يغيّر حالتها، فلا تُحمَّل شحنة وهي تنطلق */
export const lockTrip = async (tx: Tx, id: number) =>
  found(await tx.select().from(trips).where(eq(trips.id, id)).for("update"));

/** لمن يحمّل فيها أو ينزل منها: أكثر من موظف معاً، ولا تنطلق أثناء ذلك */
const holdTrip = async (tx: Tx, id: number) =>
  found(await tx.select().from(trips).where(eq(trips.id, id)).for("share"));

/** الرحلة التي تخصها العملية، بعد التأكد أنها تقبل هذه الشحنة. null لما لا رحلة له */
export async function tripFor(
  tx: Tx,
  row: ShipmentRow,
  { operation, tripId }: OperationInput,
): Promise<TripRow | null> {
  if (operation === "load_transfer") {
    if (tripId === undefined) throw invalidField("tripId", "اختر الرحلة التي تُحمَّل فيها");
    const trip = await holdTrip(tx, tripId);
    assertTakes(trip, row);
    await assertNotInBag(tx, trip, row);
    return trip;
  }
  if (row.tripId === null) return null;
  if (operation === "arrive") {
    return found(await tx.select().from(trips).where(eq(trips.id, row.tripId)));
  }
  if (operation !== "unload") return null;
  const trip = await holdTrip(tx, row.tripId);
  if (trip.status !== "loading") {
    throw new AppError(409, "trip_left", "انطلقت الرحلة. تُستلم الشحنة في فرع الوصول");
  }
  return trip;
}

/** ما في كيس يُحمَّل معه. الكيس يدخل الرحلة أولاً، ثم ما فيه */
async function assertNotInBag(tx: Tx, trip: TripRow, row: ShipmentRow): Promise<void> {
  if (row.bagId === null) return;
  const [bag] = await tx.select({ tripId: bags.tripId }).from(bags).where(eq(bags.id, row.bagId));
  if (bag?.tripId !== trip.id) {
    throw new AppError(409, "in_bag", "داخل كيس. امسح الكيس نفسه");
  }
}

function assertTakes(trip: TripRow, row: ShipmentRow): void {
  if (trip.status !== "loading") {
    throw new AppError(409, "trip_left", "انطلقت الرحلة أو أُغلقت");
  }
  if (trip.fromBranchId !== row.currentBranchId) {
    throw new AppError(409, "wrong_trip", "الرحلة لا تنطلق من مخزن هذه الشحنة");
  }
  const target = targetBranch(row);
  if (target !== null && target !== trip.toBranchId && !trip.isRelay) {
    throw new AppError(409, "other_destination", "وجهتها فرع آخر، وهذه الرحلة لا تمر به");
  }
}
