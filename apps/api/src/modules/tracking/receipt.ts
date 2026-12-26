/** إيصال التسليم للزبون. بلا هاتف كامل ولا عنوان */
import { formatDateTime, GOVERNORATES, maskPhone } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import { type ExportDocument, facts } from "../../exports/document.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export async function receiptOf(tx: Tx, row: ShipmentRow): Promise<ExportDocument> {
  const [area] = row.areaId
    ? await tx.select({ name: areas.name }).from(areas).where(eq(areas.id, row.areaId))
    : [];
  return {
    title: "إيصال تسليم",
    about: [
      ["المتجر", row.storeName ?? row.merchantName],
      ["نُزّل من رابط التتبع", formatDateTime(new Date().toISOString())],
    ],
    sheets: [
      facts("الإيصال", [
        ["رقم الشحنة", row.number],
        ["دفعت عند الاستلام، بالدينار", row.codAmount],
        ["سُلّمت", formatDateTime(row.statusChangedAt.toISOString())],
        ["المستلم", row.recipientName],
        ["الهاتف", maskPhone(row.recipientPhone)],
        ["المنطقة", [GOVERNORATES[row.governorate], area?.name].filter(Boolean).join("، ")],
        ["المندوب", row.courierName],
        ["لديك مشكلة في الشحنة؟", "افتح رابط التتبع واضغط «عندي مشكلة» خلال 30 يوماً من التسليم"],
      ]),
    ],
  };
}
