/** نتائج من هاتف المندوب لم تقبلها حال الشحنة. تبقى أمام المشرف، ولا يُقفل اليوم قبلها */
import type { CourierResult, UnplacedResult } from "@dahab/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments, unplacedResults } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";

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

/** الإعادة لنفس المندوب والشحنة والنوع تأخذ الجواب الأول ولو حُسمت. تبدّل أحدها محاولة أخرى. */
export async function unplacedMessage(
  tx: Tx,
  actor: Actor,
  { requestId, number, result }: { requestId: string; number: string; result: CourierResult },
): Promise<string | null> {
  // المعرّف فريد بين الفروع ولو لم يرَ المندوب صف الفرع الآخر. لا تخرج الرسالة من
  // القاعدة إلا لصاحبها في فرعها وللشحنة والنتيجة نفسيهما، ولو نُقلت الشحنة لاحقاً.
  const [prior] = await elevated(tx, () =>
    tx
      .select({
        message: sql<string | null>`case when
        ${unplacedResults.courierId} = ${actor.id}
        and ${unplacedResults.branchId} = ${actor.branchId}
        and ${unplacedResults.result} = ${result}
        and ${shipments.number} = ${number}
        then ${unplacedResults.message} end`,
      })
      .from(unplacedResults)
      .innerJoin(shipments, eq(shipments.id, unplacedResults.shipmentId))
      .where(eq(unplacedResults.requestId, requestId)),
  );
  if (!prior) return null;
  if (prior.message !== null) return prior.message;
  throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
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
