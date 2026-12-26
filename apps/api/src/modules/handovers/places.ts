/** المكان الذي نستلم منه ونسلّم إليه: متجر، أو التاجر نفسه إذا لا متاجر له */
import { and, eq, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { type handovers, merchants, type pickups, stores } from "../../db/schema/index.ts";
import { sameStore } from "../../lib/scope.ts";

export interface MerchantPlace {
  merchantId: number;
  storeId: number | null;
}
export interface Place extends MerchantPlace {
  branchId: number;
}

export const isAt = (table: typeof handovers | typeof pickups, place: MerchantPlace) =>
  and(eq(table.merchantId, place.merchantId), sameStore(table.storeId, place.storeId));

/** الفرع الذي يخدمه الآن، وهل المتجر يعمل. فارغ إذا لا وجود لمتجر كهذا عند هذا التاجر */
export async function findPlace(
  tx: Tx,
  { merchantId, storeId }: MerchantPlace,
): Promise<{ branchId: number; isActive: boolean } | undefined> {
  const [place] = await elevated(tx, () =>
    storeId === null
      ? tx
          .select({ branchId: merchants.branchId, isActive: sql<boolean>`true` })
          .from(merchants)
          .where(eq(merchants.id, merchantId))
      : tx
          .select({ branchId: stores.branchId, isActive: stores.isActive })
          .from(stores)
          .where(and(eq(stores.id, storeId), eq(stores.merchantId, merchantId))),
  );
  return place;
}
