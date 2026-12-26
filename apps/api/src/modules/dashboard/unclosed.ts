/** فروع عملت أمس ولم تُقفل يومها: نقدها لم يُجرد ولم يُعتمد */
import { can, type Permission } from "@dahab/shared";
import { and, gte, inArray } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { branchClosings } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { workingDay } from "../branch-cash/working-day.ts";
import { dayBefore, type daysOf, onDay } from "./figures.ts";

/** القاعدة تعرض الإقفال لهؤلاء وحدهم. ولغيرهم تبدو كل الفروع غير مقفلة */
const SEES_CLOSINGS: readonly Permission[] = ["cash.receive", "cash.approve", "money.read"];

/** اليوم المعروض ويومان قبله، وفيها دائماً ما يُسأل عن إقفاله */
export const DAYS_TO_CLOSE = 3;
/** اليوم السابق لليوم المعروض. وقبل السادسة صباحاً يوم النقد لم ينتهِ، فيُسأل عن الذي قبله */
export const dayToClose = (day: string): string => {
  const before = dayBefore(day);
  const lastEnded = dayBefore(workingDay());
  if (before > lastEnded) return lastEnded;
  return before;
};

/**
 * true لفرع عمل في ذلك اليوم ولم يُقفل فيه ولا بعده. ومن لم يعمل فيه ليس في القائمة، فلا تنبيه عن يوم عطلة.
 * null لمن لا يرى نقد الفروع.
 */
export async function unclosedOf(
  tx: Tx,
  actor: Actor,
  days: Awaited<ReturnType<typeof daysOf>>,
  day: string,
): Promise<Map<number, boolean> | null> {
  if (!SEES_CLOSINGS.some((permission) => can(actor, permission))) return null;
  const worked = onDay(days, day).flatMap(({ branchId, outForDelivery, delivered }) =>
    branchId !== null && outForDelivery + delivered > 0 ? [branchId] : [],
  );
  if (worked.length === 0) return new Map();
  const closed = await tx
    .selectDistinct({ branchId: branchClosings.branchId })
    .from(branchClosings)
    .where(and(inArray(branchClosings.branchId, worked), gte(branchClosings.day, day)));
  const done = new Set(closed.map(({ branchId }) => branchId));
  return new Map(worked.map((id) => [id, !done.has(id)]));
}
