/** سطر السؤال نفسه: قراءته وقفله وجوابه وإغلاقه */
import type { PickupCheckAnswer } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { handovers, pickupChecks, shipments } from "../../db/schema/index.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import type { HandoverFile } from "./handover-items.ts";

export type CheckRow = typeof pickupChecks.$inferSelect;
interface Answerer {
  id?: string;
  memberId?: number;
  name: string | null;
}

const openOf = (shipmentId: number) =>
  and(eq(pickupChecks.shipmentId, shipmentId), eq(pickupChecks.isOpen, true));

export const openCheck = async (tx: Tx, shipmentId: number): Promise<CheckRow | undefined> =>
  (await tx.select().from(pickupChecks).where(openOf(shipmentId)))[0];

/** تبقى خارج العدد في جواب واحد: وعد التاجر أن يعيد تغليفها */
export const answerCheck = (tx: Tx, id: number, answer: PickupCheckAnswer, by: Answerer) =>
  tx
    .update(pickupChecks)
    .set({
      ...{ answer, answeredAt: new Date(), isOpen: answer === "repacks" },
      ...{ answeredBy: by.id, answeredByMember: by.memberId, answeredByName: by.name },
    })
    .where(eq(pickupChecks.id, id));

/** ما ينتظر جواباً من هذا النوع في كشف مفتوح. يقفل الكشف ثم الشحنة، كما يفعل المسح */
export async function lockWaiting(
  tx: Tx,
  id: number,
  kind: CheckRow["kind"],
): Promise<{ check: CheckRow; file: HandoverFile; row: ShipmentRow }> {
  const isIt = and(eq(pickupChecks.id, id), eq(pickupChecks.kind, kind));
  const [file] = await tx
    .select()
    .from(handovers)
    .where(
      eq(handovers.id, tx.select({ id: pickupChecks.handoverId }).from(pickupChecks).where(isIt)),
    )
    .for("update");
  if (!file) throw notFound("الشحنة");
  const [found] = await tx
    .select({ row: shipments, check: pickupChecks })
    .from(shipments)
    .innerJoin(pickupChecks, eq(pickupChecks.shipmentId, shipments.id))
    .where(isIt)
    .for(SHIPMENT_LOCK, { of: shipments });
  if (!found) throw notFound("الشحنة");
  const { check, row } = found;
  if (!check.isOpen || check.answer !== null) {
    throw new AppError(409, "already_answered", "انتهى هذا السؤال، أو لم تعد الشحنة أمام المندوب");
  }
  return { check, file, row };
}

/** انتهى الكشف، أو تحركت الشحنة بغير طريقه. ما وقف خارج عدده بقي عند التاجر */
export const closeChecks = (tx: Tx, of: { handoverId: number } | { shipmentId: number }) =>
  tx
    .update(pickupChecks)
    .set({ isOpen: false, answer: "left", answeredAt: new Date() })
    .where(
      and(
        eq(pickupChecks.isOpen, true),
        "handoverId" in of
          ? eq(pickupChecks.handoverId, of.handoverId)
          : eq(pickupChecks.shipmentId, of.shipmentId),
      ),
    );
