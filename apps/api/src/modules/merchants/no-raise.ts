/** لا يسري رفع على تاجر بلا إشعار. الاتفاق طريقه، لأن له تاريخ بداية وقبولاً */
import type { Merchant } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import { raisesFees } from "../prices/price-notice.ts";
import { storesOf } from "./stores.service.ts";

type Placed = Pick<Merchant, "id" | "branchId" | "priceListId">;

/** من أين تخرج شحناته: من متاجره الفعالة، أو من فرعه إذا لم يكن له متجر */
export async function sendersOf(tx: Tx, merchant: Placed) {
  const stores = (await storesOf(tx, merchant.id)).filter((store) => store.isActive);
  const places = stores.length > 0 ? stores : [{ id: null, branchId: merchant.branchId }];
  return places.map((place) => ({
    merchantId: merchant.id,
    storeId: place.id,
    priceListId: merchant.priceListId,
    originBranchId: place.branchId,
  }));
}

/** هل ترتفع أجرة أي منطقة عليه إذا تغير فرعه أو قائمته؟ */
export async function raisesOn(tx: Tx, before: Placed, after: Placed): Promise<boolean> {
  const was = await sendersOf(tx, before);
  for (const [index, sender] of (await sendersOf(tx, after)).entries()) {
    const old = was[index];
    if (old && (await raisesFees(tx, old, sender))) return true;
  }
  return false;
}
