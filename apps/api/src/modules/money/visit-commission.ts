import { DELIVERED_STATUSES, isoDayOf } from "@dahab/shared";
import {
  aliasedTable,
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  notExists,
} from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { merchantDues, shipments } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { endOf, startOf } from "../../lib/today.ts";
import { holdCourier } from "../courier-days/duty.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

/** إذا دُفع حق التاجر يبقى سطره، ويُكتب إلغاؤه في سطر بعده */
export function activeDelivery(tx: Tx, courierId: string) {
  const undone = aliasedTable(merchantDues, "undone");
  return and(
    eq(merchantDues.courierId, courierId),
    eq(merchantDues.kind, "delivery"),
    isNull(merchantDues.voidAt),
    notExists(
      tx
        .select({ id: undone.id })
        .from(undone)
        .where(
          and(
            eq(undone.shipmentId, merchantDues.shipmentId),
            inArray(undone.kind, ["delivery_undone", "delivery_cancelled"]),
            gt(undone.id, merchantDues.id),
          ),
        ),
    ),
  );
}

interface Visit {
  courierId: string;
  at: Date;
}

/** يوم التسليم الأصلي في بغداد، حتى لو كان الإلغاء بعده بأيام */
async function otherDeliveries(tx: Tx, row: ShipmentRow, { courierId, at }: Visit) {
  const day = isoDayOf(at);
  return elevated(tx, () =>
    tx
      .select({
        id: merchantDues.id,
        number: shipments.number,
        commission: merchantDues.commission,
      })
      .from(merchantDues)
      .innerJoin(shipments, eq(shipments.id, merchantDues.shipmentId))
      .where(
        and(
          eq(shipments.orderNumber, row.orderNumber ?? ""),
          ne(shipments.id, row.id),
          inArray(shipments.status, [...DELIVERED_STATUSES]),
          activeDelivery(tx, courierId),
          gte(merchantDues.at, startOf(day)),
          lt(merchantDues.at, endOf(day)),
        ),
      )
      .orderBy(asc(merchantDues.id)),
  );
}

export async function isVisitPaid(tx: Tx, row: ShipmentRow, visit: Visit): Promise<boolean> {
  if (row.orderNumber === null) return false;
  // التسليم والتصحيح على طردين مختلفين لا يتشاركان قفل الشحنة
  await holdCourier(tx, visit.courierId);
  return (await otherDeliveries(tx, row, visit)).some((one) => one.commission > 0);
}

/** قفل المندوب مأخوذ في holdDelivery. تبقى عمولة الزيارة في الدفتر كما هي، ويتغير الطرد الذي يحملها فقط */
export async function keepVisitPay(
  tx: Tx,
  { after, actor }: ShipmentHappening,
  due: Visit & { id: number; commission: number },
): Promise<boolean> {
  if (after.orderNumber === null || !due.commission) return false;
  const others = await otherDeliveries(tx, after, due);
  const next = others[0];
  if (!next || others.some((one) => one.commission > 0)) return false;
  await elevated(tx, async () => {
    await tx.update(merchantDues).set({ commission: 0 }).where(eq(merchantDues.id, due.id));
    await tx
      .update(merchantDues)
      .set({ commission: due.commission })
      .where(eq(merchantDues.id, next.id));
  });
  await writeAudit(tx, NO_REQUEST, {
    actor,
    action: "shipment.commission_moved",
    entity: { id: after.number, label: after.number },
    branchId: after.currentBranchId,
    before: { number: after.number },
    after: { number: next.number },
  });
  return true;
}
