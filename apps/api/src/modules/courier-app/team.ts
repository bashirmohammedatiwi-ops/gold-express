/** المندوب الرئيسي من هاتفه: من تحته وما مع كل منهم، ويعطي منهم من يشاء قسماً مما معه أو يستعيده */
import type { CourierTeam, giveToTeamBody } from "@dahab/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { shipmentsInScope } from "../../lib/scope.ts";
import { courierNow } from "../courier-days/held.ts";
import { mainOf, takenFor, teamOf } from "../courier-days/main-courier.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK } from "../shipments/shipment-row.ts";
import { deliveredSince, stateOfDay } from "./own-day.ts";

export async function viewTeam(tx: Tx, actor: Actor): Promise<CourierTeam> {
  const main = await mainOf(tx, actor.id);
  const members: CourierTeam["members"] = [];
  for (const { id, fullName, phone } of await teamOf(tx, actor.id)) {
    const { day } = await courierNow(tx, id);
    members.push({
      ...{ courierId: id, courierName: fullName, phone, state: stateOfDay(day) },
      held: await tx.$count(
        shipments,
        and(eq(shipments.holderUserId, id), eq(shipments.status, "out_for_delivery")),
      ),
      delivered: day ? await deliveredSince(tx, id, day.startedAt) : 0,
      cash: await takenFor(tx, id, actor.id),
    });
  }
  return { main: main && { courierName: main.name, phone: main.phone }, members };
}

/**
 * كلها أو لا شيء. ما صار عند من طُلبت له من قبل يُترك، فإعادة الطلب لا تغير شيئاً.
 * تنتقل العهدة من هذه اللحظة، ويوافق عليها من أخذها كما يوافق على قائمته.
 */
export const giveToTeam = (
  db: Db,
  operations: OperationsService,
  actor: Actor,
  { courierId, numbers }: z.output<typeof giveToTeamBody>,
): Promise<{ moved: number }> =>
  db.asActor(actor, async (tx) => {
    const wanted = [...new Set(numbers)];
    // بترتيب واحد، فلا ينتظر طلبان متزامنان أحدهما الآخر
    const rows = await tx
      .select()
      .from(shipments)
      .where(and(inArray(shipments.number, wanted), shipmentsInScope(actor)))
      .orderBy(asc(shipments.id))
      .for(SHIPMENT_LOCK);
    if (rows.length !== wanted.length) throw notFound("الشحنة");
    const theirs = [actor.id, ...(await teamOf(tx, actor.id)).map(({ id }) => id)];
    let moved = 0;
    for (const row of rows) {
      if (row.holderUserId === null || !theirs.includes(row.holderUserId)) {
        const text = `الشحنة ${row.number} ليست معك ولا مع من يعمل تحتك`;
        throw new AppError(409, "not_holder", text);
      }
      if (row.holderUserId === courierId) continue;
      await operations.apply(tx, actor, row, { operation: "hand_over" }, courierId);
      moved++;
    }
    return { moved };
  });
