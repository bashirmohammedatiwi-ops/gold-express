/** ما على المندوب مع التجار الآن: من يمر عليه، وما ينتظر التأكيد، وما أخذه ولم يصل المخزن */
import { type CourierErrands, pickupTimeText } from "@dahab/shared";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  handoverItems,
  handovers,
  merchants,
  pickups,
  shipments,
  stores,
} from "../../db/schema/index.ts";
import { IS_OPEN_FILE } from "./handover-file.ts";
import { readPickups } from "./pickup-view.ts";

/** ما يراه المندوب في مرة واحدة. لا يصل أحد إليه في يوم */
const MOST = 100;

export async function errandsOf(tx: Tx, courierId: string, today: string): Promise<CourierErrands> {
  const counts = await openCountsOf(tx, courierId);
  const begun = new Set(counts.map(({ id }) => id));
  const asked = await readPickups(
    tx,
    and(eq(pickups.courierId, courierId), isNull(pickups.endedAt)),
    [asc(pickups.dueAt), asc(pickups.id)],
    MOST,
  );
  return {
    // ما بدأ عدّه يظهر كشفه مكان طلبه
    pickups: asked
      .filter(({ handoverId }) => handoverId === null || !begun.has(handoverId))
      .map(({ id, merchantId, storeId, day, part, isLate, count, note, status, ...place }) => ({
        ...{ id, merchantId, storeId, isLate, count, note },
        ...{ merchantName: place.merchantName, storeName: place.storeName },
        ...{ phone: place.merchantPhone, address: place.address },
        when: pickupTimeText({ day, part }, today),
        isOnWay: status === "on_way",
      })),
    counts,
    taken: await takenBy(tx, courierId),
  };
}

/** اسم التاجر وهاتفه بصلاحية النظام، فالمندوب لا يفتح ملفه */
const openCountsOf = (tx: Tx, courierId: string): Promise<CourierErrands["counts"]> =>
  elevated(tx, () =>
    tx
      .select({
        id: handovers.id,
        kind: handovers.kind,
        status: handovers.status,
        merchantName: merchants.name,
        storeName: stores.name,
        phone: merchants.phone,
        address: sql<string | null>`coalesce(${stores.address}, ${merchants.address})`,
        count: sql<number>`(select count(*)::int from ${handoverItems}
          where ${handoverItems.handoverId} = ${handovers.id})`,
      })
      .from(handovers)
      .innerJoin(merchants, eq(merchants.id, handovers.merchantId))
      .leftJoin(stores, eq(stores.id, handovers.storeId))
      .where(and(eq(handovers.courierId, courierId), IS_OPEN_FILE))
      .orderBy(asc(handovers.id))
      .limit(MOST),
  );

/** أكد التاجر عددها، وما زالت معه حتى يمسحها المخزن */
export const takenBy = (tx: Tx, courierId: string): Promise<number> =>
  tx.$count(
    shipments,
    and(eq(shipments.holderUserId, courierId), eq(shipments.status, "picked_up")),
  );
