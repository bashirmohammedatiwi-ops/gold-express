/** أين مال الشحنة: شرطه في القائمة، والطريق السريع إليه. لا مبلغ هنا */
import type { MoneyFilter } from "@dahab/shared";
import { and, eq, gt, inArray, isNotNull, isNull, ne, not, or, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import {
  branchRemits,
  deliveryMoney,
  earlyDues,
  merchantDues,
  openPayouts,
  remitsOnWay,
  shipments,
} from "../../db/schema/index.ts";
import { IS_DELIVERED, IS_OPEN } from "../../lib/scope.ts";

/** نقدها عليه حين تُسلَّم. الراجعة لا يُقبض منها شيء */
export const WITH_CUSTOMER = and(
  IS_OPEN,
  eq(shipments.direction, "forward"),
  isNull(shipments.returnDecidedAt),
  gt(shipments.codAmount, 0),
);

/** ما يجيب عنه حق التاجر. مع الزبون لا حق بعد، وما دُفع يُقرأ من سطره */
type DuePlace = Exclude<MoneyFilter, "customer" | "paid">;
/** «دُفع للتاجر» و«خرج إليه» حالُ حقه، ولو كان نقدها عند المندوب: المضمون يُدفع له قبله */
const DUE_IS: Record<DuePlace, SQL | undefined> = {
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
  return sql`(${IS_DELIVERED} and ${moneyOf(sql`${shipments.id}`, money)})`;
}

const { kind, voidAt, carrierId, cashAt, keptAt, paidAt } = merchantDues;
const BOXED_AT = sql`coalesce(${keptAt}, ${cashAt})`;
const dues = (where: SQL | undefined): SQL =>
  sql`select ${merchantDues.id}, ${merchantDues.shipmentId} from ${merchantDues} where ${and(eq(kind, "delivery"), isNull(voidAt), where)}`;
/** ما دخل صندوق الفرع ولم يُدفع، بوقت دخوله */
const boxedIn = (branchId: SQL, when: SQL): SQL =>
  dues(
    and(
      eq(merchantDues.branchId, branchId),
      sql`${isNull(paidAt)} and ${cashAt} is not null and ${when}`,
    ),
  );
const inPayouts = (where?: SQL): SQL =>
  dues(
    inArray(
      merchantDues.payoutId,
      sql`(select ${openPayouts.id} from ${openPayouts} ${where ?? sql``})`,
    ),
  );

/**
 * الأماكن التي قد لا يكون فيها إلا القليل، أو لا شيء. نبدأ من سببها لا من كل ما لم يُدفع:
 * أربعة أيام من غير المدفوع 600 ألف شحنة، والبحث فيها عن توريد في الطريق غير موجود ثلاث ثوانٍ.
 * هذه أوسع مما نريد قليلاً، وجواب delivery_money هو الحكم.
 */
const FEW: Partial<Record<MoneyFilter, SQL>> = {
  courier: dues(and(isNull(cashAt), isNull(carrierId))),
  carrier: dues(and(isNull(cashAt), isNotNull(carrierId))),
  branch: sql`select boxed.* from ${branchRemits} cross join lateral (${boxedIn(
    sql`${branchRemits.branchId}`,
    sql`${BOXED_AT} >= coalesce(${branchRemits.lastAt}, '-infinity')`,
  )} offset 0) as boxed union all ${inPayouts(sql`where ${openPayouts.status} in ('reviewed', 'approved')`)}`,
  to_company: sql`select boxed.* from ${remitsOnWay} cross join lateral (${boxedIn(
    sql`${remitsOnWay.branchId}`,
    sql`${BOXED_AT} < ${remitsOnWay.sentAt}
      and ${BOXED_AT} >= coalesce(${remitsOnWay.previousAt}, '-infinity')`,
  )} offset 0) as boxed`,
  to_merchant: inPayouts(sql`where ${openPayouts.status} = 'out'`),
  reserved: inPayouts(),
  held: sql`${dues(isNotNull(merchantDues.heldByCaseId))} union all ${dues(isNotNull(merchantDues.waitsFor))}`,
};

/** لا سبب قليلاً تبدأ منه، فتُقرأ من الأحدث */
export const isMany = (money: MoneyFilter): money is "company" | "owed" | "available" =>
  money !== "customer" && money !== "paid" && FEW[money] === undefined;

/** ما لم ينته أمره: لم يُدفع، أو لم يُعدّ نقده. له فهرسه، وكل مكان غير «دُفع للتاجر» منه */
const UNFINISHED = sql`(${deliveryMoney.paidAt} is null or ${deliveryMoney.cashAt} is null)`;
/**
 * لشحنة سُلّمت، برقمها. أكثر ما سلّمه الفرع في عمره دُفع، فيُعرف من الفهرس أنه انتهى ولا تُقرأ
 * الدفعات والتوريدات لكل شحنة منه.
 */
export const moneyOf = (id: SQL, money: DuePlace): SQL =>
  sql`exists (select from ${deliveryMoney}
    where ${deliveryMoney.shipmentId} = ${id} and ${UNFINISHED} and ${DUE_IS[money]} offset 0)`;

/** أحدث ما دُفع */
export const latestPaid = (where: SQL | undefined, depth: number): SQL =>
  sql`(select ${merchantDues.shipmentId} from ${merchantDues}
    where ${eq(kind, "delivery")} and ${isNull(voidAt)} and ${isNotNull(paidAt)}
      and ${newest(where, merchantDues.shipmentId, depth)})`;

/**
 * طريق «أين مالها» في كل الشركة والإقليم: من سبب المكان، أو من أحدث ما لم ينته أمره.
 * isNarrow: معها فلتر آخر يسقط أكثرها.
 */
export function pathToMoney(
  money: DuePlace,
  isNarrow: boolean,
): (where: SQL | undefined, depth: number) => SQL {
  const few = FEW[money];
  const isThere = guessedHalf(DUE_IS[money]);
  if (few) {
    // تُرتب أولاً ثم تُفحص واحدة واحدة حتى نبلغ ما يكفي: قد تكون عمل يوم كامل
    return (where, depth) => sql`(select few.shipment_id
      from (select * from (${few}) as every_one order by shipment_id desc offset 0) as few
      cross join lateral (select ${deliveryMoney.id} from ${deliveryMoney}
        where ${deliveryMoney.id} = few.id and ${isThere} offset 0) as there
      where ${newest(where, sql`few.shipment_id`, depth)})`;
  }
  if (isNarrow) {
    return (where, depth) => sql`(select ${deliveryMoney.shipmentId} from ${deliveryMoney}
      where ${UNFINISHED} and ${isThere} and ${newest(where, deliveryMoney.shipmentId, depth)})`;
  }
  // بلا فلتر آخر كلها مما يُعرض، فتُفتح الشحنة بعد أن نعرف أن مالها هناك: قبل أول شحنة في صندوق
  // الشركة أكثر من مئة ألف أحدث منها مالها عند غيرها
  return (where, depth) => sql`(select there.shipment_id
    from (select ${deliveryMoney.shipmentId} from ${deliveryMoney}
      where ${UNFINISHED} and ${isThere} order by ${deliveryMoney.shipmentId} desc
      limit ${UNTIL_ENOUGH}) as there
    where ${newest(where, sql`there.shipment_id`, depth)})`;
}

/**
 * القاعدة لا تعرف كم شحنة في كل مكان، وتظنها قليلة فتجمع كل ما لم يُدفع وترتبه لتأخذ خمسين.
 * والشرط داخل case تحسبه نصفها، فتمشي من الأحدث وتقف.
 */
const guessedHalf = (is: SQL | undefined): SQL => sql`case when ${is} then true else false end`;

/**
 * كل الصفوف، والقاعدة تظنها عُشرها لأنها لا تعرف الرقم قبل أن تعمل، فتمشي على الفهرس وتقف عند ما
 * يكفي. مع offset 0 تظن أننا نريدها كلها، فترتب ما لم يُدفع كله حين تقل الدفعات المفتوحة.
 */
export const UNTIL_ENOUGH = sql`(select ${Number.MAX_SAFE_INTEGER}::bigint)`;

const newest = (where: SQL | undefined, id: SQL | PgColumn, depth: number) =>
  sql`exists (select from ${shipments} where ${shipments.id} = ${id}
      and ${and(IS_DELIVERED, where)} offset 0)
    order by ${id} desc limit ${depth}`;
