/** مندوب عند زبون تاجر يستعمل التطبيق، وينتظر موافقته على مبلغ أقل */
import { and, asc, eq, gt, isNotNull, isNull, notExists } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import {
  amountRequests,
  cases,
  merchantMembers,
  merchants,
  shipments,
} from "../../db/schema/index.ts";
import { Events } from "../../lib/events.ts";
import { AmountWriter } from "../../modules/amounts/amount-writer.ts";
import { ChangeWriter } from "../../modules/changes/change-writer.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";

const LESS = 5000;

export function addAmountScenes(db: Db): Promise<void> {
  const events = new Events();
  const writer = new AmountWriter(new ChangeWriter(events, new OperationsService(db, events)));
  return db.asSystem(async (tx) => {
    const [found] = await tx
      .select({ row: shipments })
      .from(shipments)
      .innerJoin(merchants, eq(merchants.id, shipments.merchantId))
      .innerJoin(
        merchantMembers,
        and(
          eq(merchantMembers.merchantId, merchants.id),
          eq(merchantMembers.job, "owner"),
          isNotNull(merchantMembers.joinedAt),
        ),
      )
      .where(
        and(
          eq(shipments.status, "out_for_delivery"),
          eq(shipments.direction, "forward"),
          isNotNull(shipments.holderUserId),
          isNull(shipments.returnDecidedAt),
          gt(shipments.codAmount, 2 * LESS),
          notExists(tx.select().from(cases).where(eq(cases.shipmentId, shipments.id))),
        ),
      )
      .orderBy(asc(shipments.id))
      .limit(1);
    if (!found?.row.holderUserId) throw new Error("no shipment at a door for a demo amount");
    const { row } = found;
    const courier = { id: row.holderUserId ?? "", fullName: row.holderName ?? "" };
    const request = await writer.open(tx, { actor: courier }, row, {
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
