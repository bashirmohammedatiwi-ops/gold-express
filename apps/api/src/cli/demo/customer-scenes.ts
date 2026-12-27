/** زبونة تكرر الشراء من التاجر، وزبون يعرفه غيره، لتجربة بطاقة الزبون */
import { and, asc, eq, inArray, isNotNull, ne, type SQL, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import {
  customerCardSettings,
  followUpCalls,
  moduleSwitches,
  shipmentEvents,
  shipments,
} from "../../db/schema/index.ts";
import type { DemoCompany } from "./company.ts";

const REGULAR = { recipientPhone: "07705550121", recipientName: "مريم حسن" };
const OF_OTHERS = { recipientPhone: "07705550122", recipientName: "حيدر جواد" };

/** استلم 5 ورفض 2 ولم يرد مرة، فتظهر الدرجة والحلقة كاملة */
const RECEIVED = 5;
const NOT_RECEIVED = [
  ["refused", "refused_on_arrival"],
  ["refused", "refused_on_arrival"],
  ["no_answer", "no_answer"],
] as const;

export async function addCustomerScenes(
  db: Db,
  merchantId: number,
  storeId: number,
  { najaf, people }: DemoCompany,
) {
  await db.asSystem(async (tx) => {
    // الزبائن هنا وهميون، فلا ينتظر تشغيل القسم رأي المحامي
    await tx.insert(moduleSwitches).values({ module: "customers", enabled: true });
    await tx.update(customerCardSettings).set({ sharesAddresses: true, sharesScores: true });
    /** شحنات مضت تصير لهذا الزبون */
    const give = async (customer: typeof REGULAR, past: SQL | undefined, count: number) => {
      const chosen = tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(past)
        .orderBy(asc(shipments.id))
        .limit(count);
      return tx
        .update(shipments)
        .set(customer)
        .where(inArray(shipments.id, chosen))
        .returning({ id: shipments.id });
    };
    const isDelivered = and(eq(shipments.status, "delivered"), isNotNull(shipments.areaId));
    const isHers = and(eq(shipments.merchantId, merchantId), eq(shipments.storeId, storeId));
    await give(REGULAR, and(isDelivered, isHers), RECEIVED);
    await give(OF_OTHERS, and(isDelivered, ne(shipments.merchantId, merchantId)), 1);

    for (const [reason, result] of NOT_RECEIVED) {
      const isOnlyFor = sql`(select array_agg(distinct ${shipmentEvents.reason})
        from ${shipmentEvents} where ${shipmentEvents.shipmentId} = ${shipments.id}
          and ${shipmentEvents.type} = 'fail_attempt') = array[${reason}]`;
      const isFree = ne(shipments.recipientPhone, REGULAR.recipientPhone);
      const returned = and(eq(shipments.status, "returned"), isFree, isOnlyFor);
      const [one] = await give(REGULAR, returned, 1);
      if (!one) throw new Error(`demo has no parcel returned for ${reason}`);
      await tx.insert(followUpCalls).values({
        ...{ shipmentId: one.id, branchId: najaf.id, party: "customer", result },
        ...{ actorId: people.najafSupport.id, actorName: people.najafSupport.fullName },
      });
    }
  });
}
