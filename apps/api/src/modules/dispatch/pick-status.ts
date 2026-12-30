/** عند ضياع ردّ الإسناد: ما نفّذه هذا الموظف من هذه القائمة وما زال مخططاً للمندوب نفسه. */
import { bulkPreviewBody, pickBody } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { processedRequests, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { courierInScope } from "../courier-days/couriers.service.ts";
import { assertNotPast } from "./plan-rules.ts";
import { verifySelectionOwner } from "./selection-owner.ts";

export const pickStatusBody = pickBody.pick({ courierId: true, day: true }).extend({
  items: bulkPreviewBody.shape.items.refine(
    (items) => new Set(items.map((item) => item.requestId.toLowerCase())).size === items.length,
    "رقم عملية مكرر",
  ),
  expectedUserId: z.uuid(),
});

export async function pickStatus(
  tx: Tx,
  actor: Actor,
  { items, expectedUserId, courierId, day }: z.output<typeof pickStatusBody>,
) {
  verifySelectionOwner(actor.id, expectedUserId);
  if (actor.scope !== "branch" || actor.branchId === null) throw notFound("الفرع");
  // لا يُحفظ يوم الخطة في سجل العمليات. نتحقق من اليوم المطلوب ومن الخطة الحالية.
  assertNotPast(day);
  const { branchId } = await courierInScope(tx, actor, courierId);
  if (branchId !== actor.branchId) throw notFound("المندوب");
  const rows = await tx
    .select({ requestId: processedRequests.id, number: shipments.number })
    .from(processedRequests)
    .innerJoin(shipments, eq(shipments.id, processedRequests.shipmentId))
    .where(
      and(
        eq(processedRequests.actorId, actor.id),
        eq(processedRequests.operation, "assign"),
        inArray(
          processedRequests.id,
          items.map(({ requestId }) => requestId),
        ),
        shipmentsInScope(actor),
        eq(shipments.currentBranchId, branchId),
        eq(shipments.destinationBranchId, branchId),
        eq(shipments.plannedCourierId, courierId),
      ),
    );
  // لا يثبت رقم العملية وحده شحنة أخرى في القائمة، ولا يخرج رقم غير الذي أرسله الموظف.
  const done = new Map(rows.map(({ requestId, number }) => [requestId, number]));
  const confirmed = items.flatMap(({ requestId, number }) =>
    done.get(requestId.toLowerCase()) === number ? [number] : [],
  );
  return { confirmed };
}
