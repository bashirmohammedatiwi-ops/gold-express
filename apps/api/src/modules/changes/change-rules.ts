/** من يجيب عن التغيير */
import { can } from "@dahab/shared";
import type { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { ChangeRow } from "./change-file.ts";

export const CHANGE_READERS = [
  "shipments.follow_up",
  "shipments.store",
  "couriers.witness",
  "audit.read",
] as const;

/** قرار ما طلبه التاجر من تطبيقه للمتابعة وحدها، أينما كانت الشحنة */
export const mayDecide = (actor: Actor, { status }: Pick<ChangeRow, "status">): boolean =>
  status === "asked" && can(actor, "shipments.follow_up");

type Held = Pick<typeof shipments.$inferSelect, "holderUserId">;

/** self بيده الشحنة. call اتصل به أو يقف أمامه، ويكتب ما قاله */
export function mayAnswer(
  actor: Actor,
  { holderUserId }: Held,
  { status, place, branchId }: Pick<ChangeRow, "status" | "place" | "branchId">,
): "self" | "call" | null {
  if (status !== "waiting" && status !== "stuck") return null;
  const asks = can(actor, "shipments.follow_up");
  // ما تعذر ينتظر التاجر، ومن اتصل به هو من يجيب
  if (status === "stuck") return asks ? "call" : null;
  if (place === "courier" && holderUserId === actor.id) return "self";
  const isHere = actor.scope !== "branch" || actor.branchId === branchId;
  if (!isHere) return asks ? "call" : null;
  if ((place === "store" || place === "merchant") && can(actor, "shipments.store")) return "self";
  const stands = place === "courier" && can(actor, "couriers.witness");
  return asks || stands ? "call" : null;
}
