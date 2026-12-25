/**
 * المهل: متى تنتهي مهلة بدأت الآن. القصيرة تمشي في ساعات دوام الفرع، والطويلة ساعات عادية،
 * والطوارئ لا توقفها عطلة. بغداد بلا توقيت صيفي، فالفرق عن العالمي ثلاث ساعات دائماً.
 */
import { isoDayOf } from "./format.ts";
import { isWorkDay, nextWorkDay, type WorkCalendar } from "./work-days.ts";
import type { WorkRules } from "./work-rules.ts";

export type Allowance =
  /** ساعات دوام، ويكمل ما بقي منها في يوم العمل التالي */
  | { clock: "work"; minutes: number }
  /** ساعات عادية. إذا انتهت في عطلة تمتد إلى ظهر أول يوم عمل */
  | { clock: "plain"; hours: number }
  /** حتى نهاية يوم العمل رقم كذا بعد اليوم. صفر لليوم نفسه */
  | { clock: "days"; days: number }
  /** لا يوقفه شيء: الطوارئ والحوادث وعدّ الضياع */
  | { clock: "always"; hours: number };

export interface Office {
  calendar: WorkCalendar;
  hours: Pick<WorkRules, "opensAt" | "closesAt">;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOON = 12;

const at = (day: string, hour: number): number => Date.parse(`${day}T00:00:00+03:00`) + hour * HOUR;

export function deadline(from: Date, allowance: Allowance, office: Office): Date {
  switch (allowance.clock) {
    case "always":
      return new Date(from.getTime() + allowance.hours * HOUR);
    case "plain": {
      const end = new Date(from.getTime() + allowance.hours * HOUR);
      const day = isoDayOf(end);
      if (isWorkDay(day, office.calendar)) return end;
      return new Date(at(nextWorkDay(day, office.calendar), NOON));
    }
    case "days":
      return endOfWorkDay(from, allowance.days, office);
    case "work":
      return afterWork(from, allowance.minutes, office);
  }
}

function endOfWorkDay(from: Date, days: number, { calendar, hours }: Office): Date {
  let day = isoDayOf(from);
  // ما وصل بعد الدوام أو في عطلة يومه الأول هو يوم العمل التالي
  if (!isWorkDay(day, calendar) || from.getTime() >= at(day, hours.closesAt)) {
    day = nextWorkDay(day, calendar);
  }
  for (let i = 0; i < days; i++) day = nextWorkDay(day, calendar);
  return new Date(at(day, hours.closesAt));
}

function afterWork(from: Date, minutes: number, { calendar, hours }: Office): Date {
  let day = isoDayOf(from);
  let now = from.getTime();
  let left = minutes * MINUTE;
  if (!isWorkDay(day, calendar)) day = nextWorkDay(day, calendar);
  while (true) {
    now = Math.max(now, at(day, hours.opensAt));
    const today = Math.max(0, at(day, hours.closesAt) - now);
    if (left <= today) return new Date(now + left);
    left -= today;
    day = nextWorkDay(day, calendar);
  }
}

/** كل درجة تصعيد لها نصف مهلة ما قبلها. لا تقل عن ربع ساعة، إلا ما كان أقصر منها من الأصل */
export function halved(allowance: Allowance, level: number): Allowance {
  const part = 2 ** level;
  switch (allowance.clock) {
    case "work":
      return { clock: "work", minutes: shorter(allowance.minutes, part, 15) };
    case "plain":
    case "always":
      return { clock: allowance.clock, hours: shorter(allowance.hours, part, 0.25) };
    case "days":
      return { clock: "days", days: Math.floor(allowance.days / part) };
  }
}

const shorter = (whole: number, part: number, least: number): number =>
  Math.max(Math.min(whole, least), whole / part);
