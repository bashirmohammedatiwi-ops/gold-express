/**
 * من يعدّ نقد المندوب أو يشهد عليه لا يرى مبلغ ما سلّمه قبل أن يُعدّ، في أي شاشة أو ملف.
 * فلا يكتب أحد الرقم الذي يتوقعه النظام، ولا يعرفه المندوب ممن أمامه.
 */
import { can, type Permission } from "@dahab/shared";
import { and, isNull, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../db/client.ts";
import { deliveryMoney, merchantDues, shipments } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import { IS_DELIVERED, inBranches } from "./scope.ts";

/** بعمله الذي أمامه، أو بعمل آخر له: من يغطي محاسباً غداً لا يعرف اليوم ما سيعدّه */
const inAnyWork = (actor: Actor, permission: Permission): boolean =>
  can(actor, permission) || (actor.elsewhere?.includes(permission) ?? false);

export const receivesCash = (actor: Actor): boolean => inAnyWork(actor, "cash.receive");
export const countsCash = (actor: Actor): boolean =>
  receivesCash(actor) || inAnyWork(actor, "couriers.witness");

/** محاسب الإدارة يعدّ التوريد، ونقد المندوب يُعدّ أمامه في فرعه. فمن يغطي فرعاً يعدّ فيه من تغطيته */
export const countsCouriers = (actor: Actor): boolean =>
  can(actor, "cash.receive") && actor.scope !== "company";
/** قد يعرف مندوباً يقف أمامه بكم سلّم: يعدّ نقده أو يشهد عليه، بعمله هذا أو بعمل آخر له */
export const facesCouriers = (actor: Actor): boolean =>
  countsCouriers(actor) ||
  inAnyWork(actor, "couriers.witness") ||
  (actor.elsewhere?.includes("cash.receive") ?? false);

/** نقد هذه الشحنة ما زال بذمة المندوب. لاستعلام فيه جدول الشحنات */
export const CASH_NOT_COUNTED = sql<boolean>`(${IS_DELIVERED} and exists (
  select 1 from ${merchantDues} where ${merchantDues.shipmentId} = ${shipments.id}
    and ${merchantDues.cashAt} is null and ${merchantDues.voidAt} is null))`;

/** محاسب الإدارة: يعدّ ما تورّده الفروع، فلا يرى كم أُرسل قبل عدّه */
const countsRemits = (actor: Actor): boolean =>
  actor.scope === "company" && can(actor, "cash.receive");

/** نقدها في توريد خرج من الفرع ولم يستلمه أحد. لاستعلام فيه جدول الشحنات */
const ON_THE_WAY = sql<boolean>`(${IS_DELIVERED} and exists (
  select from ${deliveryMoney} where ${deliveryMoney.shipmentId} = ${shipments.id}
    and ${deliveryMoney.place} = 'to_company' offset 0))`;

/**
 * مبلغ الشحنة كما يراه هذا المستخدم. null مخفي حتى العدّ.
 * الإخفاء بمكان مالها، لا بالفلتر الذي وصل به إليها: من يجمع بفلتر آخر يعرف المبلغ نفسه.
 */
export function visibleAmount(actor: Actor): SQL<number | null> {
  if (!countsCash(actor)) return sql`${shipments.codAmount}`.mapWith(Number);
  const waits = countsRemits(actor) ? sql`${CASH_NOT_COUNTED} or ${ON_THE_WAY}` : CASH_NOT_COUNTED;
  return sql`case when ${waits} then null else ${shipments.codAmount} end`.mapWith(Number);
}

/** في فروعه نقد لم يُعدّ، فمجموع قبض اليوم يكشفه */
export async function hidesTodayTotal(tx: Tx, actor: Actor): Promise<boolean> {
  if (actor.scope !== "branch" || !countsCash(actor)) return false;
  const [waiting] = await tx
    .select({ id: merchantDues.id })
    .from(merchantDues)
    .where(
      and(
        inBranches(actor, merchantDues.branchId),
        isNull(merchantDues.cashAt),
        isNull(merchantDues.voidAt),
      ),
    )
    .limit(1);
  return waiting !== undefined;
}
