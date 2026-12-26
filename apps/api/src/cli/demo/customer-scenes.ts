/** زبونة تكرر الشراء من التاجر، وزبون يعرفه غيره، لتجربة بطاقة الزبون */
import { and, asc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { moduleSwitches, shipments } from "../../db/schema/index.ts";

const REGULAR = { recipientPhone: "07705550121", recipientName: "مريم حسن" };
const OF_OTHERS = { recipientPhone: "07705550122", recipientName: "حيدر جواد" };

export async function addCustomerScenes(db: Db, merchantId: number, storeId: number) {
  await db.asSystem(async (tx) => {
    // الزبائن هنا وهميون، فلا ينتظر تشغيل القسم رأي المحامي
    await tx.insert(moduleSwitches).values({ module: "customers", enabled: true });
    const isDelivered = and(eq(shipments.status, "delivered"), isNotNull(shipments.areaId));
    for (const [customer, isFrom] of [
      [REGULAR, and(eq(shipments.merchantId, merchantId), eq(shipments.storeId, storeId))],
      [OF_OTHERS, ne(shipments.merchantId, merchantId)],
    ] as const) {
      const past = tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(and(isDelivered, isFrom))
        .orderBy(asc(shipments.id))
        .limit(1);
      await tx.update(shipments).set(customer).where(inArray(shipments.id, past));
    }
  });
}
