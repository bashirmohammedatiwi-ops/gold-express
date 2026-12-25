/** صف الشحنة وأحداثها: القفل والتسجيل */
import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";

export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentPatch = Partial<typeof shipments.$inferInsert>;
type EventInput = Omit<typeof shipmentEvents.$inferInsert, "shipmentId" | "status">;

/** سُجلت نتيجة زيارتها الحالية، أو أُوقفت قبلها */
export const hasResult = (row: ShipmentRow): boolean =>
  row.attemptFailedAt !== null || row.notReachedAt !== null || row.returnDecidedAt !== null;
export const needsResult = () =>
  new AppError(409, "needs_result", "سجّل نتيجة زيارتها أولاً، أو «لم يصل إليها»");

/**
 * يمنع تغييرها ولا يمنع الإشارة إليها. القفل الأقوى يوقف من يكتب مستحقها وهو ينتظر المندوب،
 * فينتظر كل منهما الآخر.
 */
export const SHIPMENT_LOCK = "no key update";

export async function lockShipment(tx: Tx, actor: Actor, number: string): Promise<ShipmentRow> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsInScope(actor)))
    .for(SHIPMENT_LOCK);
  if (!row) throw notFound("الشحنة");
  return row;
}

export async function recordEvent(tx: Tx, row: ShipmentRow, event: EventInput): Promise<void> {
  await tx.insert(shipmentEvents).values({ ...event, shipmentId: row.id, status: row.status });
}

/** الفرع الذي تقصده الشحنة في اتجاهها الحالي */
export const HEADED_TO = sql`case ${shipments.direction} when 'return' then ${shipments.originBranchId}
  else ${shipments.destinationBranchId} end`;
