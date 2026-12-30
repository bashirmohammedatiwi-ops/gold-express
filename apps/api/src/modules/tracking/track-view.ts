/** ما يراه الزبون من شحنته. لا يخرج منه هاتفه ولا عنوانه، فالرابط قد يصل إلى غيره */
import {
  addDays,
  changeWay,
  daysBetween,
  dueWorkDay,
  FINAL_STATUSES,
  isDelivered,
  isoDayOf,
  isWorkDay,
  nextWorkDay,
  parcelOf,
  problemsFor,
  TRACK_TRIES,
  type Tracking,
  trackParcel,
  trackState,
  trackSteps,
  type Workplace,
} from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import {
  branches,
  movedShipments,
  openings,
  shipmentChanges,
  trackingLinks,
  users,
} from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import { type Situation, situationOf } from "../changes/change-facts.ts";
import { type CourierAtWork, courierNow, isListed } from "../courier-days/held.ts";
import { siblingsOf } from "../shipments/order-parcels.ts";
import { hasResult, type ShipmentRow } from "../shipments/shipment-row.ts";
import { reportsOf } from "./track-reports.ts";

/** يُنادى بصلاحية النظام */
export async function viewTracked(
  tx: Tx,
  row: ShipmentRow,
  keys: readonly string[],
): Promise<Omit<Tracking, "messages">> {
  const place = await workplaceOf(tx, row.destinationBranchId ?? row.currentBranchId);
  const { today, rules } = place;
  const isOver = FINAL_STATUSES.includes(row.status);
  const isComingBack = row.direction === "return" || row.returnDecidedAt !== null;
  const isOnWay = !isOver && !isComingBack && row.status !== "new";
  const isMissing = isOnWay && (await openCasesOf(tx, row.id, ["missing"])).length > 0;
  const courier = isOnWay && !isMissing ? await courierToday(tx, row) : null;
  const comesOn = isOnWay && !isMissing ? comingDay(row, place, courier !== null) : null;
  const [link] = await tx.select().from(trackingLinks).where(eq(trackingLinks.shipmentId, row.id));
  const daysOver = isOver ? daysBetween(isoDayOf(row.statusChangedAt), today) : null;
  const askedDay = isOnWay ? await waitingDay(tx, row.id) : null;
  // موعد بعد اليوم له مندوبه، ومن معه الشحنة الآن لا يُتصل به عنه
  const isPutOff = row.postponedTo !== null && row.postponedTo > today;
  const mayChoose = comesOn !== null && askedDay === null;
  const isHere = isDelivered(row.status);
  const { status, direction, originBranchId, destinationBranchId } = row;
  const facts = {
    ...{ status, direction, isMissing, returnDecided: row.returnDecidedAt !== null },
    isUnmoved: await wasUnmoved(tx, row),
  };
  return {
    number: row.number,
    isTest: false,
    shopName: row.storeName ?? row.merchantName,
    ...trackState({
      ...facts,
      ...{ comesOn, today },
      hasFailed: row.attemptFailedAt !== null && row.failureReason !== null,
    }),
    steps: trackSteps({
      ...facts,
      crossesBranches: originBranchId !== destinationBranchId,
      hasArrived: row.currentBranchId === destinationBranchId,
    }),
    comesOn,
    hours: comesOn ? { from: rules.opensAt, to: rules.closesAt } : null,
    amount: row.codAmount,
    parcel: parcelOf(row),
    siblings: (await siblingsOf(tx, row)).map((one) => ({
      ...{ no: one.parcelNo ?? 0, token: one.trackingToken },
      title: trackParcel({ ...one, returnDecided: one.returnDecidedAt !== null }),
    })),
    deliveredAt: isHere ? row.statusChangedAt.toISOString() : null,
    mayOpen: isOnWay ? row.allowOpen : null,
    courier: courier && !isPutOff ? await contactOf(tx, courier) : null,
    // موقع كتبه المتجر لا يمنعه أن يرسل موقعه
    place: isOnWay ? (link?.placedAt && !link.fromMerchant ? "sent" : "ask") : null,
    days: mayChoose ? daysToChoose(await situationOf(tx, row), place, comesOn) : [],
    askedDay,
    problems: problemsFor({ status: row.status, hasCourier: row.courierId !== null, daysOver }),
    hasReceipt: isHere,
    isStopped: (link?.wrongTries ?? 0) >= TRACK_TRIES,
    helpPhone: await phoneOf(tx, row.destinationBranchId ?? row.currentBranchId),
    reports: await reportsOf(tx, row, keys),
  };
}

/** إلغاء نقل الفرع يلغي شحناته هنا، والقطعة ما زالت تصل صاحبها من النظام القديم */
const wasUnmoved = async (tx: Tx, { id, status, oldNumber }: ShipmentRow): Promise<boolean> =>
  status === "cancelled" &&
  oldNumber !== null &&
  (await tx.$count(
    movedShipments,
    and(
      eq(movedShipments.shipmentId, id),
      sql`${movedShipments.openingId} in (select ${openings.id} from ${openings}
        where ${openings.status} = 'cancelled')`,
    ),
  )) > 0;

/** مندوب يومه مفتوح والشحنة في قائمته. رقمه لا يظهر في غير هذا اليوم */
async function courierToday(tx: Tx, row: ShipmentRow): Promise<CourierAtWork | null> {
  if (row.status !== "out_for_delivery" || row.holderUserId === null) return null;
  const courier = await courierNow(tx, row.holderUserId);
  return courier.day?.closedAt === null && isListed(row, courier) ? courier : null;
}

/** null إذا لم تصل فرعه، أو وصلت ولم يُحدد يومها */
function comingDay(row: ShipmentRow, place: Workplace, isListedToday: boolean): string | null {
  const { today, calendar } = place;
  if (row.postponedTo && row.postponedTo >= today) return dueWorkDay(row.postponedTo, calendar);
  if (row.status !== "out_for_delivery") return null;
  if (hasResult(row)) return nextWorkDay(today, calendar);
  return isListedToday ? today : dueWorkDay(today, calendar);
}

/** أيام العمل بعد اليوم حتى آخر أيام التأجيل، غير الموعد الحالي */
export function daysToChoose(
  { facts }: Situation,
  { today, calendar }: Workplace,
  comesOn: string | null,
): string[] {
  // موعد قاله بنفسه يستطيع أن يغيره بنفسه
  const { way } = changeWay("date", { ...facts, isCustomersDate: false });
  if (way === "no" || facts.dateUntil === null) return [];
  return Array.from({ length: daysBetween(today, facts.dateUntil) }, (_, i) =>
    addDays(today, i + 1),
  ).filter((day) => day !== comesOn && isWorkDay(day, calendar));
}

async function waitingDay(tx: Tx, shipmentId: number): Promise<string | null> {
  const [asked] = await tx
    .select({ day: shipmentChanges.after })
    .from(shipmentChanges)
    .where(
      and(
        eq(shipmentChanges.shipmentId, shipmentId),
        eq(shipmentChanges.kind, "date"),
        eq(shipmentChanges.asker, "customer"),
        eq(shipmentChanges.status, "asked"),
      ),
    );
  return asked?.day ?? null;
}

async function contactOf(tx: Tx, { id, fullName }: CourierAtWork) {
  const [user] = await tx.select({ phone: users.phone }).from(users).where(eq(users.id, id));
  return user ? { name: fullName, phone: user.phone } : null;
}

async function phoneOf(tx: Tx, branchId: number): Promise<string | null> {
  const [branch] = await tx
    .select({ phone: branches.phone })
    .from(branches)
    .where(eq(branches.id, branchId));
  return branch?.phone ?? null;
}
