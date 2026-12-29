/** ما يُعرف من جداول أخرى عن صفوف القائمة: مالها ومستنداته، ورحلتها، ومتى دخلت المخزن */
import type { ListedShipment, MoneyPlace, ShipmentSummary } from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { deliveryMoney, shipments } from "../../db/schema/index.ts";
import { IS_DELIVERED } from "../../lib/scope.ts";
import { WITH_CUSTOMER } from "./money-place.ts";
import { STORED_AT } from "./shipment-filters.ts";

/** بقراءة واحدة بعد أن تُعرف الصفوف، فلا يثقل البحث عنها */
export async function listedRows(
  tx: Tx,
  rows: (ShipmentSummary & { id: number })[],
): Promise<ListedShipment[]> {
  if (rows.length === 0) return [];
  // الملف آلاف الصفوف، والقاعدة لا تأخذ كل رقم وحده
  const ids = sql.param(`{${rows.map(({ id }) => id).join()}}`);
  const facts = await tx
    .select({
      id: shipments.id,
      isWithCustomer: sql<boolean>`${WITH_CUSTOMER}`,
      place: deliveryMoney.place,
      due: deliveryMoney.due,
      closingId: deliveryMoney.closingId,
      payoutId: deliveryMoney.payoutId,
      tripId: sql<number | null>`(select l.trip_id from trip_shipments l
        where l.shipment_id = ${shipments.id} order by l.loaded_at desc limit 1)`,
      storedAt: STORED_AT,
    })
    .from(shipments)
    .leftJoin(deliveryMoney, and(eq(deliveryMoney.shipmentId, shipments.id), IS_DELIVERED))
    .where(sql`${shipments.id} = any (${ids}::bigint[])`);
  const known = new Map(facts.map((fact) => [fact.id, fact]));
  return rows.map(({ id, ...row }) => {
    const fact = known.get(id);
    const place: MoneyPlace | null = fact?.isWithCustomer ? "customer" : (fact?.place ?? null);
    return {
      ...row,
      money: {
        ...{ place, isMerchantPaid: fact?.due === "paid" },
        ...{ closingId: fact?.closingId ?? null, payoutId: fact?.payoutId ?? null },
      },
      tripId: fact?.tripId ?? null,
      storedAt: fact?.storedAt?.toISOString() ?? null,
    };
  });
}
