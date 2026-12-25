/** كل عملية لها رقم يولده التطبيق، فإذا أُرسلت مرتين لا تُنفذ مرتين */
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { processedRequests, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";

/**
 * يحجز رقم العملية. إذا نُفذت سابقاً يرجع رقم شحنتها، فلا تتكرر.
 * طلبان متزامنان بالرقم نفسه: الثاني ينتظر الأول ثم يجد نتيجته.
 */
export async function claimRequest(
  tx: Tx,
  actor: Actor,
  id: string,
  number?: string,
): Promise<string | null> {
  const claimed = await tx
    .insert(processedRequests)
    .values({ id, actorId: actor.id })
    .onConflictDoNothing()
    .returning({ id: processedRequests.id });
  if (claimed.length > 0) return null;
  const [previous] = await tx
    .select({ actorId: processedRequests.actorId, number: shipments.number })
    .from(processedRequests)
    .innerJoin(shipments, eq(shipments.id, processedRequests.shipmentId))
    .where(eq(processedRequests.id, id));
  if (previous?.actorId !== actor.id || (number && previous.number !== number)) {
    throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
  }
  return previous.number;
}

export const completeRequest = (tx: Tx, id: string, shipmentId: number) =>
  tx.update(processedRequests).set({ shipmentId }).where(eq(processedRequests.id, id));
