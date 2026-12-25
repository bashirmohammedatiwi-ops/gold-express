/** ما بقي مع مندوب حتى يوم التنبيه ولم يُتابع في هذا الخروج، يدخل القائمة وحده */
import { daysKept } from "@dahab/shared";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { followUps, shipments } from "../../db/schema/index.ts";
import { inTurn } from "../../lib/in-turn.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { heldOf } from "../courier-days/held.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { needFollowUp } from "./follow-up-file.ts";

const STILL_OUT = and(
  eq(shipments.status, "out_for_delivery"),
  isNull(shipments.returnDecidedAt),
  // خرجت أمس لا تصل يومها الثاني قبل الغد، مهما كان الإعداد
  lt(shipments.wentOutAt, sql`now() - interval '1 day'`),
  // موعد قادم يعني أن أحداً كلّم زبونها
  or(
    isNull(shipments.postponedTo),
    sql`${shipments.postponedTo} < (now() at time zone 'Asia/Baghdad')::date`,
  ),
  sql`not exists (select 1 from ${followUps} where ${followUps.shipmentId} = ${shipments.id}
    and (${followUps.closedAt} is null or ${followUps.openedAt} > ${shipments.wentOutAt}))`,
);

export async function followKeptLong(db: Db): Promise<void> {
  const places = await db.asSystem((tx) =>
    tx.selectDistinct({ branchId: shipments.currentBranchId }).from(shipments).where(STILL_OUT),
  );
  await inTurn(places, async ({ branchId }) => {
    const kept = await db.asSystem((tx) => keptLongIn(tx, branchId));
    await inTurn(kept, ({ id }) => db.asSystem((tx) => follow(tx, id)));
  });
}

async function keptLongIn(tx: Tx, branchId: number): Promise<ShipmentRow[]> {
  const place = await workplaceOf(tx, branchId);
  const out = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.currentBranchId, branchId), STILL_OUT))
    .orderBy(shipments.id);
  return out.filter((row) => daysKept(heldOf(row), place) >= place.rules.keepWarnDay);
}

async function follow(tx: Tx, id: number): Promise<void> {
  const [row] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.id, id), STILL_OUT))
    .for(SHIPMENT_LOCK, { skipLocked: true });
  if (row) await needFollowUp(tx, row, "kept_long");
}
