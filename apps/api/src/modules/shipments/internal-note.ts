/** ملاحظتنا الداخلية على الشحنة: لا تُطبع، ولا تصل إلى التاجر أو المندوب أو الزبون */
import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { shipmentNotes, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";

/** القاعدة تعيد null لمن ليس من موظفي المكتب */
export async function internalNoteOf(tx: Tx, shipmentId: number): Promise<string | null> {
  const [found] = await tx
    .select({ note: shipmentNotes.note })
    .from(shipmentNotes)
    .where(eq(shipmentNotes.shipmentId, shipmentId));
  return found?.note ?? null;
}

export async function keepNote(
  tx: Tx,
  actor: Actor,
  shipmentId: number,
  note: string | null,
): Promise<void> {
  const values = { note, updatedBy: actor.id, updatedAt: new Date() };
  await tx
    .insert(shipmentNotes)
    .values({ shipmentId, ...values })
    .onConflictDoUpdate({ target: shipmentNotes.shipmentId, set: values });
}

/** تُكتب في أي حال للشحنة، ولو انتهت */
export const writeNote = (
  db: Db,
  actor: Actor,
  number: string,
  note: string | null,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const [row] = await tx
      .select({ id: shipments.id, branchId: shipments.currentBranchId })
      .from(shipments)
      .where(and(eq(shipments.number, number), shipmentsInScope(actor)));
    if (!row) throw notFound("الشحنة");
    const before = await internalNoteOf(tx, row.id);
    if (before === note) return;
    await keepNote(tx, actor, row.id, note);
    await writeAudit(tx, meta, {
      actor,
      action: "shipment.note_changed",
      entity: { id: number, label: number },
      branchId: row.branchId,
      before: { note: before },
      after: { note },
    });
  });
