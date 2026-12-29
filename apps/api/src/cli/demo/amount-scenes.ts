/** مندوب عند زبون تاجر يستعمل التطبيق، وينتظر موافقته على مبلغ أقل */
import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { amountRequests, shipments } from "../../db/schema/index.ts";
import { AmountWriter } from "../../modules/amounts/amount-writer.ts";
import { ChangeWriter } from "../../modules/changes/change-writer.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { demoEvents } from "./demo-events.ts";
import type { DemoParcels, Sender } from "./parcels.ts";

const LESS = 5000;

export async function addAmountScenes(
  db: Db,
  parcels: DemoParcels,
  /** تاجر يستعمل صاحبه التطبيق */
  mine: Sender,
): Promise<void> {
  const events = demoEvents();
  const writer = new AmountWriter(new ChangeWriter(events, new OperationsService(db, events)));
  const [number = ""] = await parcels.out(1, mine);
  await db.asSystem(async (tx) => {
    const [row] = await tx.select().from(shipments).where(eq(shipments.number, number));
    if (!row) throw new Error("no shipment at a door for a demo amount");
    const request = await writer.open(tx, { actor: parcels.courier }, row, {
      ...{ requestId: crypto.randomUUID(), after: row.codAmount - LESS },
      reason: "agreed_less",
    });
    // يبقى ينتظر طوال العرض، ويراه صاحب الحساب من أوله
    const tomorrow = new Date(Date.now() + 24 * 3_600_000);
    await tx
      .update(amountRequests)
      .set({ dueAt: tomorrow, ownerFrom: new Date() })
      .where(eq(amountRequests.id, request.id));
  });
}
