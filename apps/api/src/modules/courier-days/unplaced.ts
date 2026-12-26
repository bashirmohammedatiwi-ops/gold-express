/** نتائج من هاتف المندوب لم تقبلها حال الشحنة. تبقى أمام المشرف، ولا يُقفل اليوم قبلها */
import type { CourierResult, UnplacedResult } from "@dahab/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipments, unplacedResults } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";

const isOpenOf = (courierId: string) =>
  and(eq(unplacedResults.courierId, courierId), isNull(unplacedResults.settledAt));

/** أكثر من قائمة يوم كاملة: هاتف يعيد ما لا يخصه، والمشرف لا يقرأ آلاف السطور */
const MOST_UNPLACED = 100;
export const hasTooManyUnplaced = async (tx: Tx, courierId: string): Promise<boolean> =>
  (await tx.$count(unplacedResults, isOpenOf(courierId))) >= MOST_UNPLACED;

/** hidden: القارئ يعدّ نقد المندوب، فلا يرى ما قبضه */
export async function unplacedOf(
  tx: Tx,
  courierId: string,
  hidden: boolean,
): Promise<UnplacedResult[]> {
  const rows = await tx
    .select({ row: unplacedResults, number: shipments.number })
    .from(unplacedResults)
    .innerJoin(shipments, eq(shipments.id, unplacedResults.shipmentId))
    .where(isOpenOf(courierId))
    .orderBy(asc(unplacedResults.id));
  return rows.map(({ row, number }) => ({
    id: row.id,
    number,
    result: row.result,
    collected: hidden ? null : row.collected,
    happenedAt: row.happenedAt.toISOString(),
    receivedAt: row.receivedAt.toISOString(),
    message: row.message,
  }));
}

/** ما قيل عنها عندما وصلت أول مرة، أو null إذا لم تصل */
export async function unplacedMessage(tx: Tx, requestId: string): Promise<string | null> {
  const [row] = await tx
    .select({ message: unplacedResults.message })
    .from(unplacedResults)
    .where(eq(unplacedResults.requestId, requestId));
  return row?.message ?? null;
}

interface Unplaced {
  requestId: string;
  shipmentId: number;
  result: CourierResult;
  collected: number | null;
  note: string | null;
  happenedAt: Date;
  message: string;
}
export const keepUnplaced = (tx: Tx, courier: Actor, branchId: number, result: Unplaced) =>
  tx
    .insert(unplacedResults)
    .values({ ...result, courierId: courier.id, branchId })
    .onConflictDoNothing();

export async function settleUnplaced(
  tx: Tx,
  actor: Actor,
  courierId: string,
  id: number,
  note: string,
): Promise<{ number: string }> {
  const [row] = await tx
    .update(unplacedResults)
    .set({
      settledAt: new Date(),
      settledBy: actor.id,
      settledByName: actor.fullName,
      settledNote: note,
    })
    .where(and(eq(unplacedResults.id, id), isOpenOf(courierId)))
    .returning({ shipmentId: unplacedResults.shipmentId });
  if (!row) throw notFound("النتيجة");
  const [shipment] = await tx
    .select({ number: shipments.number })
    .from(shipments)
    .where(eq(shipments.id, row.shipmentId));
  return { number: shipment?.number ?? "" };
}
