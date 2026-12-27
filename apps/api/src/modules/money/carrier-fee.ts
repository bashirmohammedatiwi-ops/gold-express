/** أجرة شركة التوصيل عن الشحنة التي عندها، كما ثُبتت يوم دخلت قائمتها */
import { and, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { carrierParcels } from "../../db/schema/index.ts";

export async function carrierFeeOf(tx: Tx, shipmentId: number): Promise<number> {
  const [parcel] = await elevated(tx, () =>
    tx
      .select({ fee: carrierParcels.fee })
      .from(carrierParcels)
      .where(and(eq(carrierParcels.shipmentId, shipmentId), eq(carrierParcels.status, "held"))),
  );
  if (!parcel) throw new Error(`shipment ${shipmentId} is held by no carrier`);
  return parcel.fee;
}
