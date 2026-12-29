/** يوم مكتوب في رابط أو في بحث محفوظ */
import { isoDayOf } from "./format.ts";
import { addDays } from "./work-days.ts";

/** ‏today-6 تُكتب لأنها تتحرك مع الأيام، والتاريخ لأنه لا يتحرك */
export const daysAgo = (count: number): string => (count === 0 ? "today" : `today-${count}`);

/** كم يوماً قبل اليوم. null إذا كان تاريخاً */
export function agoOf(day: string): number | null {
  const found = /^today(?:-(\d+))?$/.exec(day);
  return found ? Number(found[1] ?? 0) : null;
}

export function dayOfText(day: string, today = isoDayOf(new Date())): string {
  const ago = agoOf(day);
  return ago === null ? day : addDays(today, -ago);
}
