/** صف الشحنة وأحداثها: القفل والتسجيل */
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";

export type ShipmentRow = typeof shipments.$inferSelect;
export type ShipmentPatch = Partial<typeof shipments.$inferInsert>;
type EventInput = Omit<typeof shipmentEvents.$inferInsert, "shipmentId" | "status">;

export async function lockShipment(tx: Tx, actor: Actor, number: string): Promise<ShipmentRow> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.number, number), shipmentsInScope(actor)))
    .for("update");
  if (!row) throw notFound("الشحنة");
  return row;
}

export async function recordEvent(tx: Tx, row: ShipmentRow, event: EventInput): Promise<void> {
  await tx.insert(shipmentEvents).values({ ...event, shipmentId: row.id, status: row.status });
}
