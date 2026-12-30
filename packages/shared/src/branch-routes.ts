/** المسار بين فرعين: من يحمل عليه، وما يكلّفه، وموعده القادم */
import { addDays, WEEKDAYS } from "./work-days.ts";

export const CARRIED_BY = {
  courier: "مندوبنا",
  company: "شركة نقل",
  bus: "حافلة",
} as const;
export type CarriedBy = keyof typeof CARRIED_BY;
export const CARRIED_BY_CODES = Object.keys(CARRIED_BY) as [CarriedBy, ...CarriedBy[]];

/** أكبر كلفة تُقبل، فلا يمر صفر زائد. عن الشحنة، ثم عن الرحلة */
export const MOST_ROUTE_COST = 100_000;
export const MOST_TRIP_COST = 50_000_000;

/** أيام الخروج كما تُقرأ: «كل يوم»، أو «الأحد، الأربعاء» */
export const daysSaid = (days: readonly number[]): string =>
  days.length === 0 || days.length === 7
    ? "كل يوم"
    : days.map((day) => WEEKDAYS[day] ?? "").join("، ");

/** ما تكلّفه الرحلة على مسارها: المبلغ الثابت، ثم كل شحنة حسب منطقتها. الراجعة تُعدّ مركزاً */
export const routeCostOf = (
  route: { costTrip: number; costCenter: number; costOutskirts: number },
  carried: { center: number; outskirts: number },
): number =>
  route.costTrip + route.costCenter * carried.center + route.costOutskirts * carried.outskirts;

/**
 * متى تصل الرحلة القادمة، بساعة بغداد كما يكتبها حقل الوقت. فارغ حين لا تُعرف مدة الطريق.
 * ما فات موعده اليوم يخرج في يومه التالي.
 */
export function nextArrival(
  { days, leavesAt, hours }: { days: number[]; leavesAt: string | null; hours: number | null },
  now = new Date(),
): string {
  if (hours === null) return "";
  const [today, clock] = localText(now.getTime() + 3 * HOUR_MS).split("T") as [string, string];
  const leaves = leavesAt ?? clock;
  const goesOn = (day: string) => days.length === 0 || days.includes(new Date(day).getUTCDay());
  let day = leaves < clock ? addDays(today, 1) : today;
  while (!goesOn(day)) day = addDays(day, 1);
  return localText(Date.parse(`${day}T${leaves}Z`) + hours * HOUR_MS);
}
const HOUR_MS = 3_600_000;
const localText = (time: number) => new Date(time).toISOString().slice(0, 16);
