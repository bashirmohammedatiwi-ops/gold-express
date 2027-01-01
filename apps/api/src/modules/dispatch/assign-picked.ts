/** إسناد شحنات بعينها إلى مندوب: من قائمة حُددت، أو مُسحت واحدة واحدة */
import {
  ASSIGN_QUESTIONS,
  type AssignQuestion,
  normalizeCode,
  type Picked,
  type pickBody,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { assertNotListed } from "../carriers/follow-carrier.ts";
import { courierInScope, courierRows } from "../courier-days/couriers.service.ts";
import { findParcel } from "../scans/find-parcel.ts";
import { claimRequest, completeRequest } from "../shipments/requests.ts";
import { lockShipment, type ShipmentRow } from "../shipments/shipment-row.ts";
import { cashRooms } from "./cash-room.ts";
import { assertNotPast, assertReady, isWorking, loadOf, lockPlan } from "./plan-rules.ts";

/** المندوب كما هو قبل القائمة، وعدد ما أُضيف إليه منها */
export interface Target {
  courierId: string;
  courierName: string;
  branchId: number;
  day: string;
  load: number;
  before: number;
  added: number;
  /**
   * وصل حد نقده قبل هذه القائمة. لا نسأل عن أثر كل شحنة منها: من يوزع يشهد على عدّ نقده،
   * ومعاينة بعد معاينة على مبالغ يختارها تكشف له كم معه.
   */
  isCashFull: boolean;
}

export async function targetFor(
  tx: Tx,
  actor: Actor,
  courierId: string,
  day: string,
): Promise<Target> {
  assertNotPast(day);
  const { branchId, fullName } = await courierInScope(tx, actor, courierId);
  const [courier] = await courierRows(tx, branchId, day, courierId);
  if (!courier || !isWorking(courier)) {
    throw invalidField("courierId", "اختر مندوباً يعمل في هذا اليوم");
  }
  const cash = await cashRooms(tx, branchId, [courierId]);
  return {
    courierId,
    courierName: fullName,
    branchId,
    day,
    load: courier.load,
    before: loadOf(courier),
    added: 0,
    isCashFull: cash.of(courierId) <= 0,
  };
}

/** هل تُسند إليه، وماذا يوافق عليه من يوزع أولاً */
export function assertAssignable(
  row: ShipmentRow,
  target: Target,
  accepted: readonly AssignQuestion[],
): void {
  assertReady(row, target.branchId, target.day);
  if (row.plannedCourierId === target.courierId) {
    throw new AppError(409, "already_his", "موزعة عليه من قبل");
  }
  const ask = (question: AssignQuestion, isAsked: boolean) => {
    if (isAsked && !accepted.includes(question)) {
      throw new AppError(409, question, ASSIGN_QUESTIONS[question]);
    }
  };
  ask("planned_elsewhere", row.plannedCourierId !== null);
  ask("cash_full", target.isCashFull);
  ask("over_load", target.before + target.added >= target.load);
}

export interface Assigning {
  number: string;
  requestId: string;
  accepted: readonly AssignQuestion[];
}
/** true للإسناد الجديد وحده؛ النجاح السابق محسوب في حمولة المندوب. */
export async function assignPicked(
  tx: Tx,
  actor: Actor,
  target: Target,
  { number, requestId, accepted }: Assigning,
  meta: RequestMeta,
): Promise<boolean> {
  const claim = { id: requestId, operation: "assign" as const, number };
  if (await claimRequest(tx, { actorId: actor.id }, claim)) return false;
  await lockPlan(tx, target.branchId);
  const row = await lockShipment(tx, actor, number);
  await giveTo(tx, actor, target, { row, accepted }, meta);
  await completeRequest(tx, requestId, row.id);
  return true;
}

/** من يناديها أقفل خطة الفرع والشحنة */
export async function giveTo(
  tx: Tx,
  actor: Actor,
  target: Target,
  { row, accepted }: { row: ShipmentRow; accepted: readonly AssignQuestion[] },
  meta: RequestMeta,
): Promise<void> {
  const { courierId, courierName, branchId } = target;
  await assertNotListed(tx, row);
  assertAssignable(row, target, accepted);
  await tx.update(shipments).set({ plannedCourierId: courierId }).where(eq(shipments.id, row.id));
  await writeAudit(tx, meta, {
    actor,
    action: "courier.assigned",
    entity: { id: courierId, label: courierName },
    branchId,
    after: { shipment: row.number },
  });
}

/** مسحة قبل الإسناد: تُعرف الشحنة ويُقال ما يمنعها، ولا يُحفظ شيء حتى يعتمد القائمة كلها */
export async function pick(
  tx: Tx,
  actor: Actor,
  { courierId, day, code, picked }: z.output<typeof pickBody>,
): Promise<Picked> {
  const target = { ...(await targetFor(tx, actor, courierId, day)), added: picked };
  try {
    const row = await findParcel(tx, actor, normalizeCode(code));
    const found = { number: row.number, name: row.recipientName ?? row.merchantName };
    try {
      await assertNotListed(tx, row);
      assertAssignable(row, target, []);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const isQuestion = error.code in ASSIGN_QUESTIONS;
      return { ...found, answer: isQuestion ? "asks" : "refused", message: error.message };
    }
    return { ...found, answer: "picked", message: null };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    const { message, choices } = error;
    return { number: null, name: null, answer: "refused", message, choices };
  }
}
