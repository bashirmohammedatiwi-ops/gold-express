/** ما بعهدة المندوبين الآن، مقروءاً بقاعدة البقاء */
import {
  type ClosingNeed,
  daysKept,
  type HeldShipment,
  type HeldShipmentRow,
  isDueToday,
  isoDayOf,
  type KeptSoFar,
  mustReturn,
  postponeUntil,
  shipmentValue,
  type Workplace,
} from "@dahab/shared";
import { and, asc, desc, eq, isNull, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Tx } from "../../db/client.ts";
import {
  areas,
  courierDays,
  courierLeaves,
  courierSetups,
  shipments,
  users,
} from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import { holdersOf } from "../../lib/roles.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { IS_MISSING } from "../cases/shipment-cases.ts";
import { hasResult, type ShipmentRow } from "../shipments/shipment-row.ts";
import { holdCourier } from "./duty.ts";

type DayRow = typeof courierDays.$inferSelect;

export interface CourierAtWork {
  id: string;
  fullName: string;
  branchId: number;
  isActive: boolean;
  /** يعمل تحته، وعليه نقده. null يعمل وحده */
  main: { id: string; name: string } | null;
  leaves: { from: string; to: string }[];
  /** يومه المفتوح ولو كان من يوم سابق، أو يوم اليوم إذا أقفله. null قبل أن يبدأ */
  day: DayRow | null;
  /** أرقام الفرع كما تسري في يومه هذا */
  place: Workplace;
}

/** للقراءة فقط، فلا ينتظر من يكتب */
export async function courierNow(tx: Tx, courierId: string): Promise<CourierAtWork> {
  const [courier] = await couriersWhere(tx, eq(users.id, courierId));
  if (!courier) throw notFound("المندوب");
  return courier;
}

/** المندوب ويومه. القفل على سطره يمنع إقفالين أو موافقتين معاً */
export async function lockCourier(tx: Tx, courierId: string): Promise<CourierAtWork> {
  await holdCourier(tx, courierId);
  return courierNow(tx, courierId);
}

const currentDay = (today: string) => or(isNull(courierDays.closedAt), eq(courierDays.day, today));

/** تسليم العهدة يحتاج إلى يوم المندوب فقط. ننتظر قفله قبل تحديد تاريخ بغداد وقراءة اليوم المفتوح. */
export async function lockDispatchDay(tx: Tx, courierId: string) {
  await holdCourier(tx, courierId);
  const today = isoDayOf(new Date());
  const [row] = await tx
    .select({ branchId: users.branchId, day: courierDays.day, closedAt: courierDays.closedAt })
    .from(users)
    .leftJoin(courierDays, and(eq(courierDays.courierId, users.id), currentDay(today)))
    .where(and(eq(users.id, courierId), holdersOf("shipments.carry")))
    .orderBy(desc(isNull(courierDays.closedAt)), asc(courierDays.day))
    .limit(1);
  if (!row || row.branchId === null) throw notFound("المندوب");
  return { branchId: row.branchId, today, day: row.day, closedAt: row.closedAt };
}

export const couriersOfBranch = (tx: Tx, branchId: number, only?: string) =>
  couriersWhere(
    tx,
    and(eq(users.branchId, branchId), only === undefined ? undefined : eq(users.id, only)),
  );

const mainUser = alias(users, "main_user");

async function couriersWhere(tx: Tx, where: SQL | undefined): Promise<CourierAtWork[]> {
  const rows = await tx
    .select({
      id: users.id,
      fullName: users.fullName,
      branchId: users.branchId,
      isActive: users.isActive,
      mainId: mainUser.id,
      mainName: mainUser.fullName,
    })
    .from(users)
    .leftJoin(courierSetups, eq(courierSetups.courierId, users.id))
    .leftJoin(mainUser, eq(mainUser.id, courierSetups.mainCourierId))
    .where(and(where, holdersOf("shipments.carry")))
    .orderBy(asc(users.fullName));
  const [first] = rows;
  if (!first || first.branchId === null) return [];
  const place = await workplaceOf(tx, first.branchId);
  const mine = (column: typeof courierDays.courierId | typeof courierLeaves.courierId) =>
    sql`${column} in (select ${users.id} from ${users} where ${where})`;
  const days = await tx
    .select()
    .from(courierDays)
    .where(and(mine(courierDays.courierId), currentDay(place.today)))
    .orderBy(asc(courierDays.day));
  const leaves = await tx
    .select()
    .from(courierLeaves)
    .where(and(mine(courierLeaves.courierId), sql`${courierLeaves.to} >= ${place.today}`));
  const daysByCourier = Map.groupBy(days, (day) => day.courierId);
  const leavesByCourier = Map.groupBy(leaves, (leave) => leave.courierId);
  return rows.map(({ branchId, mainId, mainName, ...user }) => {
    const mineOf = daysByCourier.get(user.id) ?? [];
    const day = mineOf.find((row) => row.closedAt === null) ?? mineOf.at(-1) ?? null;
    return {
      ...user,
      branchId: branchId ?? 0,
      main: mainId && mainName ? { id: mainId, name: mainName } : null,
      leaves: leavesByCourier.get(user.id) ?? [],
      day,
      place: { ...place, today: day?.day ?? place.today },
    };
  });
}

export const heldOf = (row: ShipmentRow): HeldShipment => ({
  codAmount: row.codAmount,
  declaredValue: row.declaredValue,
  wholeAmount: row.wholeAmount,
  direction: row.direction,
  returnDecided: row.returnDecidedAt !== null,
  failureReason: row.failureReason,
  attempts: row.attempts,
  hasFailed: row.attemptFailedAt !== null,
  postponedTo: row.postponedTo,
  outOn: isoDayOf(row.wentOutAt ?? row.statusChangedAt),
  extended: row.keepExtendedAt !== null,
});

/** حدث بعد بداية يومه هذا. اليوم قد يُقفل بعد منتصف الليل، فالمقارنة باللحظة لا بالتاريخ */
const sinceStart = (moment: Date | null, { day }: CourierAtWork): boolean =>
  moment !== null && day !== null && moment >= day.startedAt;

/** دخلت قائمة هذا اليوم */
export const isListed = (row: ShipmentRow, courier: CourierAtWork): boolean =>
  sinceStart(row.listedAt, courier);
/** ثُبّت بقاؤها في إقفال هذا اليوم، لا في إقفال سابق */
export const isKept = (row: ShipmentRow, courier: CourierAtWork): boolean =>
  sinceStart(row.keptAt, courier);
/** مسحها بهاتفه في هذا اليوم، وما زال جائزاً أن تبقى معه */
export const isShown = (row: ShipmentRow, courier: CourierAtWork): boolean =>
  sinceStart(row.shownAt, courier) && mustReturn(heldOf(row), courier, courier.place) === null;

export interface HeldRow {
  row: ShipmentRow;
  areaName: string | null;
  isMissing: boolean;
}
export const heldBy = (tx: Tx, where: SQL | undefined): Promise<HeldRow[]> =>
  tx
    .select({ row: shipments, areaName: areas.name, isMissing: IS_MISSING })
    .from(shipments)
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(and(where, eq(shipments.status, "out_for_delivery")))
    .orderBy(asc(areas.name), asc(shipments.id));

/** ينتظر موافقته: ما مُسح له بعد آخر موافقة، وما بقي معه وحل موعده */
export const isOffered = (row: ShipmentRow, courier: CourierAtWork): boolean => {
  if (isListed(row, courier)) {
    const accepted = courier.day?.acceptedAt;
    return !hasResult(row) && (!accepted || (row.listedAt ?? accepted) > accepted);
  }
  return isDueToday(heldOf(row), courier.place);
};

function needOf(row: ShipmentRow, courier: CourierAtWork, isMissing: boolean): ClosingNeed | null {
  if (isMissing || isKept(row, courier) || isShown(row, courier)) return null;
  if (isListed(row, courier) && !hasResult(row)) return "result";
  return mustReturn(heldOf(row), courier, courier.place) ? "return" : "scan";
}

export function viewHeld(
  { row, areaName, isMissing }: HeldRow,
  courier: CourierAtWork,
): HeldShipmentRow {
  const held = heldOf(row);
  return {
    number: row.number,
    recipientName: row.recipientName,
    areaName,
    address: row.address,
    codAmount: row.codAmount,
    value: shipmentValue(row),
    failureReason: row.failureReason,
    reasonText: row.reasonText,
    postponedTo: row.postponedTo,
    postponeUntil: postponeUntil(row, { ...courier.place, today: isoDayOf(new Date()) }),
    attempts: row.attempts,
    dayNumber: daysKept(held, courier.place),
    isExtended: held.extended,
    onTodayList: isListed(row, courier),
    mustReturn: mustReturn(held, courier, courier.place),
    isKept: isKept(row, courier),
    isShown: isShown(row, courier),
    isMissing,
    needs: needOf(row, courier, isMissing),
  };
}

/** ما ثُبّت بقاؤه، وما مسحه المندوب وينتظر الشاهد */
export function keptSoFar(rows: readonly HeldRow[], courier: CourierAtWork): KeptSoFar {
  const kept = rows.filter(({ row }) => isKept(row, courier) || isShown(row, courier));
  return {
    count: kept.length,
    total: kept.reduce((sum, { row }) => sum + shipmentValue(row), 0),
  };
}
