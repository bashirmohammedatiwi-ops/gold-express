/** أماكن الاستلام كما يراها فريق التاجر: ما جُهز في كل متجر، وطلبه المفتوح أو المواعيد المتاحة */
import {
  type OwnPickup,
  type OwnPickupPlace,
  type OwnPickupTime,
  PICKUP_MISSES,
  type Pickup,
  pickupTimes,
  pickupTimeText,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { pickups, shipments, stores } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { IS_READY, shipmentsOfMember } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { placesOf } from "./own-places.ts";
import { readPickups } from "./pickup-view.ts";

const countOf = (where: SQL) => sql<number>`(count(*) filter (where ${where}))::int`;

/** أكثر ما يُعرض لفريق واحد على هاتف */
const MOST = 200;

interface Office {
  today: string;
  times: OwnPickupTime[];
}

export const openPickupsOf = (tx: Tx, member: Member): Promise<Pickup[]> =>
  readPickups(
    tx,
    and(placesOf(member, pickups), isNull(pickups.endedAt)),
    [asc(pickups.dueAt)],
    MOST,
  );

export async function pickupPlaces(
  tx: Tx,
  member: Member,
  open: readonly Pickup[],
): Promise<OwnPickupPlace[]> {
  const ready = await tx
    .select({
      storeId: shipments.storeId,
      count: countOf(IS_READY),
      heldBack: countOf(sql`${shipments.heldBackAt} is not null`),
      unprinted: countOf(sql`${IS_READY} and ${shipments.labelPrintedAt} is null`),
    })
    .from(shipments)
    .where(and(shipmentsOfMember(member), eq(shipments.status, "new")))
    .groupBy(shipments.storeId);
  const used = [...new Set([...ready, ...open].map(({ storeId }) => storeId))];
  // تاجر يبدأ يومه بلا شحنات ولا طلب لا يحتاج اختياراً
  const named = await storesOf(
    tx,
    used.filter((id) => id !== null),
  );
  const offices = new Map<number, Office>();
  const places: OwnPickupPlace[] = [];
  for (const storeId of used) {
    const store = named.get(storeId ?? 0);
    const branchId = store?.branchId ?? member.branchId;
    const office = offices.get(branchId) ?? (await officeOf(tx, branchId));
    offices.set(branchId, office);
    const pickup = open.find((one) => one.storeId === storeId);
    const here = ready.find((one) => one.storeId === storeId);
    places.push({
      storeId,
      storeName: store?.name ?? null,
      ready: here?.count ?? 0,
      heldBack: here?.heldBack ?? 0,
      unprinted: here?.unprinted ?? 0,
      times: office.times,
      pickup: pickup ? ownPickup(pickup, office.today) : null,
    });
  }
  return places.sort((a, b) => b.ready - a.ready);
}

async function storesOf(tx: Tx, ids: number[]) {
  const rows =
    ids.length === 0
      ? []
      : await tx
          .select({ id: stores.id, name: stores.name, branchId: stores.branchId })
          .from(stores)
          .where(inArray(stores.id, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

async function officeOf(tx: Tx, branchId: number): Promise<Office> {
  const { today, calendar } = await elevated(tx, () => workplaceOf(tx, branchId));
  const times = pickupTimes(new Date(), { calendar });
  return { today, times: times.map((time) => ({ ...time, label: pickupTimeText(time, today) })) };
}

const ownPickup = (
  { id, day, part, courierName, status, isLate, missed }: Pickup,
  today: string,
): OwnPickup => ({
  id,
  when: pickupTimeText({ day, part }, today),
  courierName,
  isOnWay: status === "on_way",
  isLate,
  missed: missed && PICKUP_MISSES[missed],
  mayChange: status !== "on_way",
});
