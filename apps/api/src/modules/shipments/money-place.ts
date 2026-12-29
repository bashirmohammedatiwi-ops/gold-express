/** أين مال الشحنة: شرطه في القائمة، والطريق السريع إليه. لا مبلغ هنا */
import type { MoneyFilter } from "@dahab/shared";
import { and, eq, gt, isNotNull, isNull, ne, not, or, type SQL, sql } from "drizzle-orm";
import { deliveryMoney, earlyDues, merchantDues, shipments } from "../../db/schema/index.ts";
import { IS_DELIVERED, IS_OPEN } from "../../lib/scope.ts";

/** نقدها عليه حين تُسلَّم. الراجعة لا يُقبض منها شيء */
export const WITH_CUSTOMER = and(
  IS_OPEN,
  eq(shipments.direction, "forward"),
  isNull(shipments.returnDecidedAt),
  gt(shipments.codAmount, 0),
);

/** «دُفع للتاجر» و«خرج إليه» حالُ حقه، ولو كان نقدها عند المندوب: المضمون يُدفع له قبله */
const DUE_IS: Record<Exclude<MoneyFilter, "customer" | "paid">, SQL | undefined> = {
  courier: eq(deliveryMoney.place, "courier"),
  carrier: eq(deliveryMoney.place, "carrier"),
  branch: eq(deliveryMoney.place, "branch"),
  to_company: eq(deliveryMoney.place, "to_company"),
  company: eq(deliveryMoney.place, "company"),
  to_merchant: eq(deliveryMoney.due, "out"),
  owed: ne(deliveryMoney.due, "paid"),
  available: or(
    eq(deliveryMoney.due, "available"),
    // كما في حساب التاجر: ما يُدفع له قبل وصول نقده جاهز أيضاً
    and(
      eq(deliveryMoney.due, "waiting"),
      sql`${deliveryMoney.id} in (select ${earlyDues.id} from ${earlyDues})`,
    ),
  ),
  reserved: eq(deliveryMoney.due, "reserved"),
  held: eq(deliveryMoney.due, "held"),
};

const deliveryDue = (is: SQL) => sql`exists (select from ${merchantDues}
  where ${merchantDues.shipmentId} = ${shipments.id} and ${merchantDues.kind} = 'delivery'
    and ${merchantDues.voidAt} is null and ${is} offset 0)`;
/** المدفوع مئات الآلاف، فيُسأل السطر نفسه بلا التوريد والدفعة. offset 0: شحنة شحنة، لا الجدول كله */
const IS_PAID = and(
  IS_DELIVERED,
  deliveryDue(isNotNull(merchantDues.paidAt)),
  not(deliveryDue(isNull(merchantDues.paidAt))),
);

export function moneyIs(money: MoneyFilter): SQL | undefined {
  if (money === "customer") return WITH_CUSTOMER;
  if (money === "paid") return IS_PAID;
  return sql`(${IS_DELIVERED} and exists (select from ${deliveryMoney}
    where ${deliveryMoney.shipmentId} = ${shipments.id} and ${DUE_IS[money]} offset 0))`;
}

/**
 * ما لم ينته أمر ماله قليل وله فهرسه، فنبدأ منه لا من الشحنات، وهذا شرطه في الدفتر.
 * المدفوع أكثر الشحنات، وما عند الزبون مفتوح وله فهرسه، فلا طريق لهما هنا.
 */
export const unfinishedMoney = (money: MoneyFilter | undefined): SQL | undefined =>
  money === undefined || money === "customer" || money === "paid" ? undefined : DUE_IS[money];

export const ofUnfinishedMoney = (is: SQL, where: SQL | undefined, depth: number): SQL =>
  sql`(select ${deliveryMoney.shipmentId} from ${deliveryMoney}
    where (${deliveryMoney.paidAt} is null or ${deliveryMoney.cashAt} is null) and ${is}
      and exists (select from ${shipments} where ${shipments.id} = ${deliveryMoney.shipmentId}
        and ${and(IS_DELIVERED, where)} offset 0)
    order by ${deliveryMoney.shipmentId} desc limit ${depth})`;
