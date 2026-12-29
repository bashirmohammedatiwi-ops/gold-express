/** كل عملية لها رقم يولده التطبيق، فإذا أُرسلت مرتين لا تُنفذ مرتين */
import type { Operation } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { processedRequests, shipments } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

/** من أرسلها: موظف عندنا، أو موظف تاجر من تطبيقه */
export type Sender = { actorId: string } | { memberId: number };

/**
 * يحجز رقم العملية. إذا نُفذت سابقاً يرجع رقم شحنتها، فلا تتكرر.
 * طلبان متزامنان بالرقم نفسه: الثاني ينتظر الأول ثم يجد نتيجته.
 */
export async function claimRequest(
  tx: Tx,
  sender: Sender,
  {
    id,
    operation,
    number,
  }: { id: string; operation: Operation | "create" | "call" | "assign"; number?: string },
): Promise<string | null> {
  const claimed = await tx
    .insert(processedRequests)
    .values({ id, ...sender, operation })
    .onConflictDoNothing()
    .returning({ id: processedRequests.id });
  if (claimed.length > 0) return null;
  const [previous] = await tx
    .select({
      actorId: processedRequests.actorId,
      memberId: processedRequests.memberId,
      operation: processedRequests.operation,
      number: shipments.number,
    })
    .from(processedRequests)
    .innerJoin(shipments, eq(shipments.id, processedRequests.shipmentId))
    .where(eq(processedRequests.id, id));
  const isSame =
    "actorId" in sender
      ? previous?.actorId === sender.actorId
      : previous?.memberId === sender.memberId;
  if (
    !previous ||
    !isSame ||
    previous.operation !== operation ||
    (number && previous.number !== number)
  ) {
    throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
  }
  return previous.number;
}

export const completeRequest = (tx: Tx, id: string, shipmentId: number) =>
  tx.update(processedRequests).set({ shipmentId }).where(eq(processedRequests.id, id));
