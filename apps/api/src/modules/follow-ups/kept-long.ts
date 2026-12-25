/** ما بقي مع مندوب حتى يوم التنبيه ولم يُتابع في هذا الخروج، يدخل القائمة وحده */
import { daysKept } from "@dahab/shared";
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { followUps, shipments } from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { heldOf } from "../courier-days/held.ts";
import { SHIPMENT_LOCK } from "../shipments/shipment-row.ts";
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
  for (const { branchId } of places) {
    await db.asSystem(async (tx) => {
      const place = await workplaceOf(tx, branchId);
      const rows = await tx
        .select()
        .from(shipments)
        .where(and(eq(shipments.currentBranchId, branchId), STILL_OUT))
        .orderBy(shipments.id)
        .for(SHIPMENT_LOCK, { skipLocked: true });
      for (const row of rows) {
        if (daysKept(heldOf(row), place) < place.rules.keepWarnDay) continue;
        await needFollowUp(tx, row, "kept_long");
      }
    });
  }
}
