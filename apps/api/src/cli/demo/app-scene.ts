/** شحنات هادئة في المخزن لصاحب متجر يستعمل التطبيق، يجرّب عليها: يغيّرها، ويوقفها، ويبلّغ عنها */
import type { DemoParcels, ParcelLine, Sender } from "./parcels.ts";

const SHELF: ParcelLine[] = [
  {
    ...{ name: "أسماء طارق", phone: "07705550601", amount: 55_000 },
    ...{ area: "المركز", address: "قرب مكتبة النهار" },
  },
  {
    ...{ name: "لمى سعد", phone: "07705550602", amount: 40_000 },
    ...{ area: "حي الجامعة", address: "خلف الحديقة" },
  },
  {
    ...{ name: "وسام نجم", phone: "07705550603", amount: 65_000 },
    ...{ area: "حي الجامعة", address: "قرب محطة الوقود" },
  },
  {
    ...{ name: "هدى قاسم", phone: "07705550604", amount: 30_000 },
    ...{ area: "المركز", address: "مقابل الصيدلية" },
  },
];

export async function addAppScene(parcels: DemoParcels, mine: Sender): Promise<void> {
  for (const line of SHELF) await parcels.bringIn(await parcels.create(mine, line));
}
