/** مندوب عند تاجر الآن: مسح ما يأخذه، وواحدة غالية تنتظر مدير الفرع ومعها صورتها وختمها */
import type { Db } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { ShipmentPhotosService } from "../../modules/delivery-proof/shipment-photos.service.ts";
import { HandoversService } from "../../modules/handovers/handovers.service.ts";
import { OperationsService } from "../../modules/shipments/operations.service.ts";
import { actorFrom } from "./actors.ts";
import type { DemoCompany } from "./company.ts";
import { demoEvents } from "./demo-events.ts";
import type { DemoParcels, ParcelLine } from "./parcels.ts";
import { brokenBox } from "./photos.ts";

const TAKEN: ParcelLine = {
  ...{ name: "إيلاف كاظم", phone: "07705550701", amount: 85_000 },
  ...{ area: "المركز", address: "قرب ساحة الميدان" },
};
const DEAR: ParcelLine = {
  ...{ name: "ضرغام حسن", phone: "07705550702", amount: 1_600_000 },
  ...{ area: "حي الجامعة", address: "مقابل المصرف" },
};

export async function addPickupCheckScene(
  db: Db,
  store: FileStore,
  { najaf }: DemoCompany,
  parcels: DemoParcels,
): Promise<void> {
  const [shop] = await db.asSystem((tx) =>
    tx
      .insert(merchants)
      .values({ name: "ساعات الغري", phone: "07829000002", branchId: najaf.id, allowOpen: true })
      .returning(),
  );
  if (!shop) throw new Error("no merchant for the demo pickup check");
  const place = { merchantId: shop.id, storeId: null };
  const taken = await parcels.create(place, TAKEN);
  const number = await parcels.create(place, DEAR);

  const courier = actorFrom(parcels.courier);
  const handovers = new HandoversService(db, new OperationsService(db, demoEvents()));
  const { id } = await handovers.startPickup(courier, place);
  for (const code of [taken, number]) await handovers.scan(courier, id, code);
  const photoId = crypto.randomUUID();
  await handovers.askManager(courier, id, { number, photoId, seal: "004812" });
  await new ShipmentPhotosService(db, store).receive(courier, {
    ...{ id: photoId, number, takenAt: new Date().toISOString() },
    bytes: await brokenBox("#4c6a88"),
  });
}
