/** ما تفعله كل مسحة حسب العمل المفتوح. الرفض خطأ AppError، وتحفظه الخدمة مع المسحة */
import { counted, isBagCode, type Scan, type ScanResult, targetBranch } from "@dahab/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, bags, scans, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { assertNotListed } from "../carriers/follow-carrier.ts";
import { closeMissing } from "../cases/shipment-cases.ts";
import { receiveLost } from "../compensations/follow-loss.ts";
import type { CourierDaysService } from "../courier-days/courier-days.service.ts";
import { addReturn } from "../handovers/handover-file.ts";
import type { OperationInput } from "../shipments/operation-effects.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { notOnAnyTrip, type Received, receivedFrom } from "./arrival.ts";
import { findParcel, refuse } from "./find-parcel.ts";
import { assertMayLeave, withParcel } from "./order-scan.ts";
import type { SessionRow } from "./session.ts";

export interface Accepted {
  /** رقم الشحنة أو الكيس، ولو مُسح رقم وصل التاجر */
  code: string;
  shipmentId: number | null;
  bagId: number | null;
  count: number;
  message: string;
  place: Scan["place"];
}
type BagRow = typeof bags.$inferSelect;

export interface Scanning {
  tx: Tx;
  actor: Actor;
  session: SessionRow;
  operations: OperationsService;
  days: CourierDaysService;
  /** رحلة أخرى وافق من يمسح أن يستلم منها */
  otherTripId: number | undefined;
}

/** عند ضياع جواب سؤال لا تكفي رسالته وحدها. نقرأ الخيارات بصلاحية الموظف الآن
 * دون تخزين أسماء إضافية أو إعادة تنفيذ الاستلام ولو صار الرقم يطابق شحنة واحدة. */
export async function replayScan(
  tx: Tx,
  actor: Actor,
  session: SessionRow,
  code: string,
  scan: Scan,
): Promise<Omit<ScanResult, "counters">> {
  const { reason } = scan;
  if (reason !== "choose_parcel" && reason !== "is_it_this" && reason !== "other_trip")
    return { scan };

  try {
    if (isBagCode(code)) {
      const bag = await lockBag(tx, code);
      if (session.kind === "arrive" && bag.status === "on_trip" && bag.tripId !== null)
        await receivedFrom(tx, session, bag.tripId, undefined);
    } else {
      const row = await findParcel(tx, actor, code);
      if (session.kind === "arrive" && reason === "other_trip" && row.tripId !== null)
        await receivedFrom(tx, session, row.tripId, undefined);
    }
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === reason) {
      if (error.choices) return { scan, choices: error.choices };
      if (error.otherTrip && error.message === scan.message)
        return { scan, otherTrip: error.otherTrip };
    }
  }
  return { scan: { ...scan, message: "تغيّرت حالة الشحنة أو الكيس. امسح الملصق من جديد" } };
}

export async function effectOf(
  scanning: Scanning,
  code: string,
  isTyped: boolean,
): Promise<Accepted> {
  const { tx, actor, session } = scanning;
  if (session.kind === "keep" && isTyped) throw refuse("typed_not_allowed");
  if (isBagCode(code)) return bagEffect(scanning, await lockBag(tx, code));
  // الكيس قبل ما فيه، كما عند تحميله، فلا ينتظر أحدهما الآخر
  if (session.kind === "unbag") await assertBagOpen(tx, session);
  const row = await findParcel(tx, actor, code);
  // رحلتها تُقرأ قبل وصولها، فبعده تخرج منها
  const received = session.kind === "arrive" ? await arriving(scanning, row) : { count: 1 };
  const after = await shipmentEffect(scanning, row);
  return {
    code: row.number,
    shipmentId: row.id,
    bagId: null,
    count: received.count,
    message:
      after.status === "lost"
        ? "وُجدت بعد تعويض تاجرها. ضعها جانباً، والمدير يسأله"
        : (received.message ?? (await withParcel(tx, after))),
    place: after.status === "at_warehouse" ? await placeOf(tx, after) : null,
  };
}

/** قُبلت قبل قليل في العمل نفسه */
export async function wasScanned(tx: Tx, session: SessionRow, shipmentId: number) {
  const [scan] = await tx
    .select({ id: scans.id })
    .from(scans)
    .where(
      and(eq(scans.sessionId, session.id), eq(scans.shipmentId, shipmentId), isNull(scans.refusal)),
    )
    .limit(1);
  return scan !== undefined;
}

async function arriving(
  { tx, session, otherTripId }: Scanning,
  row: ShipmentRow,
): Promise<Received> {
  if (row.tripId !== null) return receivedFrom(tx, session, row.tripId, otherTripId);
  if (await wasScanned(tx, session, row.id)) throw refuse("already_scanned");
  throw await notOnAnyTrip(tx, session, row);
}

async function shipmentEffect(scanning: Scanning, row: ShipmentRow): Promise<ShipmentRow> {
  const { tx, actor, session, operations, days } = scanning;
  const apply = (input: OperationInput, courierId = session.courierId ?? undefined) =>
    operations.apply(tx, actor, row, input, courierId);
  /** من يحمل نتيجة سابقة يراها بدل رسالة الحالة العامة */
  const again = async (moved: boolean) => {
    if (moved && (await wasScanned(tx, session, row.id))) throw refuse("already_scanned");
  };

  // أُعلن فقدانها ثم ظهرت في استلام أو جرد
  if (row.status === "lost" && (session.kind === "receive" || session.kind === "stocktake")) {
    return receiveLost(tx, actor, row, operations);
  }
  switch (session.kind) {
    case "receive":
      await again(row.status === "at_warehouse");
      return apply({ operation: "warehouse_in" });
    case "back":
      await again(row.status === "at_warehouse");
      assertHeldBy(row, session);
      return apply({ operation: "back_to_warehouse" }, actor.id);
    case "keep":
      assertHeldBy(row, session);
      if (row.keptAt && row.keptAt >= session.openedAt) throw refuse("already_scanned");
      return days.keep(tx, actor, row, session.courierId ?? "");
    case "go_out": {
      await again(row.holderUserId === session.courierId);
      const after = await apply({ operation: "go_out" });
      await assertMayLeave(tx, session, row);
      return after;
    }
    case "hand_over":
      await again(row.holderUserId === session.courierId);
      return apply({ operation: "hand_over" });
    case "load":
      await again(row.tripId === session.tripId);
      return apply({ operation: "load_transfer", tripId: session.tripId ?? undefined });
    case "arrive":
      return apply({ operation: "arrive" });
    case "bag":
      return putInBag(scanning, row);
    case "unbag":
      if (row.bagId !== session.bagId) throw refuse("not_in_bag");
      await tx.update(shipments).set({ bagId: null }).where(eq(shipments.id, row.id));
      return { ...row, bagId: null };
    case "to_merchant":
      if (row.merchantId !== session.merchantId) throw refuse("other_merchant");
      await addReturn(tx, actor, session.branchId, row);
      return row;
    case "stocktake":
      await again(true);
      if (row.status !== "at_warehouse" || row.currentBranchId !== session.branchId) {
        throw refuse("elsewhere");
      }
      await closeMissing(tx, row.id);
      return row;
  }
}

function assertHeldBy(row: ShipmentRow, { courierId }: SessionRow): void {
  if (row.status === "out_for_delivery" && row.holderUserId !== courierId) {
    throw refuse("other_courier", `بعهدة ${row.holderName ?? "مندوب آخر"}`);
  }
}

async function putInBag({ tx, session }: Scanning, row: ShipmentRow): Promise<ShipmentRow> {
  const { bagId } = session;
  if (row.bagId === bagId) throw refuse("already_scanned");
  if (row.status !== "at_warehouse" || row.currentBranchId !== session.branchId) {
    throw refuse("elsewhere");
  }
  if (row.bagId !== null) throw refuse("in_bag");
  await assertNotListed(tx, row);
  const bag = await assertBagOpen(tx, session);
  if (targetBranch(row) !== bag.toBranchId) throw refuse("other_destination");
  await tx.update(shipments).set({ bagId }).where(eq(shipments.id, row.id));
  return { ...row, bagId };
}

async function assertBagOpen(tx: Tx, { id, bagId }: SessionRow): Promise<BagRow> {
  if (bagId === null) throw new Error(`session ${id} has no bag`);
  const [bag] = await tx.select().from(bags).where(eq(bags.id, bagId)).for("share");
  if (bag?.status !== "open") throw refuse("bag_closed");
  return bag;
}

async function lockBag(tx: Tx, code: string): Promise<BagRow> {
  const [bag] = await tx.select().from(bags).where(eq(bags.code, code)).for("update");
  if (!bag) throw refuse("unknown_code", "لا يوجد كيس بهذا الرمز");
  return bag;
}

async function bagEffect(scanning: Scanning, bag: BagRow): Promise<Accepted> {
  const { tx, session } = scanning;
  const accepted = { code: bag.code, shipmentId: null, bagId: bag.id, place: null };
  if (session.kind === "load") {
    const count = await loadBag(scanning, bag);
    return { ...accepted, count, message: `كيس فيه ${counted(count, "shipment")}` };
  }
  if (session.kind !== "arrive") throw refuse("unknown_code", "امسح الشحنات، لا الكيس");
  if (bag.tripId === null) throw refuse("not_on_trip");
  await receivedFrom(tx, session, bag.tripId, scanning.otherTripId);
  if (bag.status === "opened") throw refuse("already_scanned");
  await tx.update(bags).set({ status: "opened" }).where(eq(bags.id, bag.id));
  // لا يُحسب واصلاً إلا ما مُسح من داخله
  return { ...accepted, count: 0, message: "افتح الكيس وامسح ما فيه" };
}

/** الكيس كله أو لا شيء منه. وإذا رُفض تُذكر كل شحنة تمنعه، لتخرج منه */
async function loadBag({ tx, actor, session, operations }: Scanning, bag: BagRow) {
  const { tripId } = session;
  if (tripId === null) throw new Error(`session ${session.id} loads no trip`);
  if (bag.tripId === tripId) throw refuse("already_scanned");
  if (bag.status === "open") throw refuse("bag_open");
  if (bag.status !== "sealed") throw refuse("elsewhere");
  await tx.update(bags).set({ status: "on_trip", tripId }).where(eq(bags.id, bag.id));
  const rows = await tx
    .select()
    .from(shipments)
    .where(eq(shipments.bagId, bag.id))
    .orderBy(asc(shipments.id))
    .for(SHIPMENT_LOCK);
  const stuck: string[] = [];
  for (const row of rows) {
    try {
      await operations.apply(tx, actor, row, { operation: "load_transfer", tripId });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      // خطأ الرحلة نفسها لا يخص شحنة دون غيرها
      if (error.code === "trip_left" || error.code === "wrong_trip") throw error;
      stuck.push(`${row.number}: ${error.message}`);
    }
  }
  if (stuck.length > 0) throw refuse("bag_stuck", `افتح الكيس وأخرج منه ${stuck.join("، و")}`);
  return rows.length;
}

/** أين يضعها من مسحها */
async function placeOf(tx: Tx, row: ShipmentRow): Promise<Scan["place"]> {
  const target = targetBranch(row);
  if (target === null) return { kind: "no_area", name: "بلا منطقة" };
  if (target !== row.currentBranchId) {
    const { rows } = await tx.execute<{ name: string }>(
      sql`select name from branch_directory where id = ${target}`,
    );
    return { kind: "transfer", name: rows[0]?.name ?? "" };
  }
  if (row.direction === "return") return { kind: "return", name: row.merchantName };
  const [area] = await tx
    .select({ name: areas.name })
    .from(areas)
    .where(eq(areas.id, row.areaId ?? 0));
  return { kind: "shelf", name: area?.name ?? "" };
}
