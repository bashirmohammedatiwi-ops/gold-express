/**
 * من يعدّ نقد المندوب أو يشهد عليه لا يرى مبلغ ما سلّمه قبل أن يُعدّ، في أي شاشة أو ملف.
 * فلا يكتب أحد الرقم الذي يتوقعه النظام، ولا يعرفه المندوب ممن أمامه.
 */
import { can } from "@dahab/shared";
import { and, isNull, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../db/client.ts";
import { merchantDues, shipments } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import { inBranches } from "./scope.ts";

export const countsCash = (actor: Actor): boolean =>
  can(actor, "cash.receive") || can(actor, "couriers.witness");

/** نقد هذه الشحنة ما زال بذمة المندوب. لاستعلام فيه جدول الشحنات */
export const CASH_NOT_COUNTED = sql<boolean>`(${shipments.status} = 'delivered' and exists (
  select 1 from ${merchantDues} where ${merchantDues.shipmentId} = ${shipments.id}
    and ${merchantDues.cashAt} is null and ${merchantDues.voidAt} is null))`;

/** مبلغ الشحنة كما يراه هذا المستخدم. null مخفي حتى العدّ */
export const visibleAmount = (actor: Actor): SQL<number | null> =>
  countsCash(actor)
    ? sql`case when ${CASH_NOT_COUNTED} then null else ${shipments.codAmount} end`.mapWith(Number)
    : sql`${shipments.codAmount}`.mapWith(Number);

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
