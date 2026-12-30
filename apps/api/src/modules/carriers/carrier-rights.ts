/** من يفعل ماذا مع الشركة: الإدارة تتفق وتحاسب، والفرع يسلّم ويستلم */
import { can, type Permission, worksIn } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { forbidden } from "../../lib/errors.ts";
import { operatorOf } from "../shipments/operator.ts";

type Permissions = [Permission, ...Permission[]];
/** من يفتح ملف الشركة. ما يراه فيه حسب عمله */
export const SEES: Permissions = [
  "partners.write",
  "money.read",
  "cash.receive",
  "shipments.store",
  "shipments.follow_up",
];
/** ومن يفتح حسابها، وهو من الإدارة العامة */
export const SEES_ACCOUNT: Permissions = ["partners.write", "money.read", "cash.receive"];

const isOffice = ({ scope }: Actor): boolean => scope === "company";

export const seesMoney = (actor: Actor): boolean =>
  isOffice(actor) && (can(actor, "money.read") || can(actor, "partners.write") || settles(actor));
export const manages = (actor: Actor): boolean => isOffice(actor) && can(actor, "partners.write");
/** الصافي يدخل صندوقه أو يخرج بدفعة يعدّها */
export const settles = (actor: Actor): boolean =>
  isOffice(actor) && can(actor, "cash.receive") && can(actor, "payouts.prepare");
export const decides = (actor: Actor): boolean =>
  isOffice(actor) && can(actor, "differences.decide");
export const charges = (actor: Actor): boolean =>
  isOffice(actor) && can(actor, "compensations.approve");

export function assertOffice(may: boolean): void {
  if (!may) throw forbidden("الاتفاق مع الشركات وحسابها للإدارة العامة");
}

export async function assertWorksAt(tx: Tx, actor: Actor, branchId: number): Promise<void> {
  if (!worksIn(await operatorOf(tx, actor), branchId)) throw forbidden("هذا عمل فرع آخر");
}

/** يطابق كشفها ويتابع فروقه: من يتفق معها أو يحسم أو يسوّي */
export const reconciles = (actor: Actor): boolean =>
  manages(actor) || settles(actor) || decides(actor);
/** والذي يفتح المسار. النطاق تفحصه الخدمة */
export const RECONCILES: Permissions = ["partners.write", "cash.receive", "differences.decide"];
