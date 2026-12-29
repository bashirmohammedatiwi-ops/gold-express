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
  type SQL,
  sql,
} from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDues, shipments } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { balance } from "../../lib/ledger.ts";
import { endOf, startOf } from "../../lib/today.ts";
import { holdCourier } from "../courier-days/duty.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { pickupPayAfter } from "./pickup-pay.ts";

/** إذا دُفع حق التاجر يبقى سطره، ويُكتب إلغاؤه في سطر بعده */
function activeDelivery(tx: Tx, courierId: string) {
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

/**
 * الطرد الذي يحمل العمولة قد يتغير بعد عدّها، أما ترتيب استحقاقها فيبقى يوم كُتب قيدها.
 * نقرأ آخر تسليم أثبت عمولة لهذه الزيارة من الدفتر نفسه، حتى لما نُقل قبل هذا الإصلاح.
 */
function originalDue(order: string | SQL, courierId: string, day: string) {
  return sql<number>`(
    select d.id from shipments s
    join merchant_dues d on d.shipment_id = s.id
    join ledger_entries e on e.shipment_id = s.id and e.at = d.at and e.kind = 'delivery'
    join ledger_lines l on l.entry_id = e.id and l.at = e.at
    join accounts a on a.id = l.account_id
    where s.order_number = ${order}
      and d.kind = 'delivery' and d.courier_id = ${courierId}
      and e.at >= ${startOf(day)} and e.at < ${endOf(day)}
      and a.kind = 'courier_commission' and a.user_id = ${courierId} and l.amount < 0
    order by d.id desc limit 1
  )`;
}

/** الأقدم يُدفع أولاً. نحمي أجور ما سلّمه أو استلمه بعد الزيارة حتى لو نُقلت عمولتها إلى طرد أحدث. */
export async function unpaidCommission(
  tx: Tx,
  { orderNumber }: ShipmentRow,
  due: Visit & { id: number; commission: number },
): Promise<number> {
  const { courierId, commission } = due;
  const owed = await balance(tx, "courier_commission", { userId: courierId });
  if (owed <= 0) return 0;
  const day = isoDayOf(due.at);
  const { at, later } = await elevated(tx, async () => {
    const [source] =
      orderNumber === null
        ? []
        : await tx
            .select({ id: merchantDues.id, at: merchantDues.at })
            .from(merchantDues)
            .where(eq(merchantDues.id, originalDue(orderNumber, courierId, day)));
    const origin = source ?? due;
    // لا تنتقل العمولة بين يومين. نفحص أصل الزيارة في اليوم نفسه وحده.
    const issued = sql`case when ${shipments.orderNumber} is not null
      and ${merchantDues.at} >= ${startOf(day)} and ${merchantDues.at} < ${endOf(day)}
      then coalesce(${originalDue(sql`${shipments.orderNumber}`, courierId, day)}, ${merchantDues.id})
      else ${merchantDues.id} end`;
    const sum = onlyRow(
      await tx
        .select({
          later: sql<number>`coalesce(sum(${merchantDues.commission}), 0)`.mapWith(Number),
        })
        .from(merchantDues)
        .innerJoin(shipments, eq(shipments.id, merchantDues.shipmentId))
        .where(
          and(
            activeDelivery(tx, courierId),
            gt(merchantDues.commission, 0),
            gt(merchantDues.id, origin.id),
            gt(issued, origin.id),
          ),
        ),
    );
    return { at: origin.at, later: sum.later };
  });
  const pickups = await pickupPayAfter(tx, courierId, at);
  return Math.min(commission, Math.max(0, owed - later - pickups));
}
