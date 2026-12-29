/**
 * ما يبقى مع المندوب بعد إقفال يومه، وما يجب أن يعود إلى المخزن.
 * القاعدة في مكان واحد: تقرؤها محطة المسح والإقفال والتوزيع والتنبيهات.
 */
import { formatMoney, formatNumber } from "./format.ts";
import type { Direction, FailureReason } from "./shipment.ts";
import {
  addDays,
  daysBetween,
  dueWorkDay,
  nextWorkDay,
  type WorkCalendar,
  workDayNumber,
} from "./work-days.ts";
import type { WorkRules } from "./work-rules.ts";

export interface HeldShipment {
  codAmount: number;
  declaredValue: number | null;
  /** مبلغها قبل أول اتفاق أن يرجع منها شيء. البضاعة كلها ما زالت معنا حتى تُسلَّم */
  wholeAmount: number | null;
  direction: Direction;
  /** تأكد راجعها أو أوقفها التاجر وهي مع المندوب */
  returnDecided: boolean;
  failureReason: FailureReason | null;
  /** زياراتها منذ إنشائها، والحالية منها */
  attempts: number;
  /** سُجلت للزيارة الحالية نتيجة غير التسليم */
  hasFailed: boolean;
  postponedTo: string | null;
  /** اليوم الذي خرجت فيه من المخزن */
  outOn: string;
  extended: boolean;
}

export interface Workplace {
  rules: WorkRules;
  calendar: WorkCalendar;
  today: string;
}
/** المندوب نفسه: هل يعود إلى العمل في أول يوم عمل قادم؟ */
export interface CourierPresence {
  isActive: boolean;
  /** إجازاته الحالية والقادمة */
  leaves: readonly { from: string; to: string }[];
}

export const RETURN_REASONS = {
  return_decided: "تأكد راجعها",
  needs_case: "تالفة أو محتواها خطأ، ولها قضية",
  no_code: "لم يصل رمزها، وقيمتها لا تبيت مع المندوب",
  visits_used: "انتهت زياراتها، وتنتظر تأكيد الراجع",
  high_value: "قيمتها فوق ما يبيت مع المندوب",
  time_over: "انتهت مدة بقائها معه",
  postponed_too_far: "موعدها بعد مدة بقائها معه",
  courier_leaves: "المندوب لا يعمل في اليوم القادم",
  long_holiday: "أمامها عطلة أطول من يوم",
} as const;
export type ReturnReason = keyof typeof RETURN_REASONS;
export const RETURN_REASON_CODES = Object.keys(RETURN_REASONS) as [ReturnReason, ...ReturnReason[]];

export type Priced = Pick<HeldShipment, "codAmount" | "declaredValue" | "wholeAmount">;
/** ما نعوضه إذا ضاعت، بالدينار: الأكبر من مبلغها وقيمتها المعلنة. ما يُدفع بالدولار قيمته معلنة دائماً */
export const shipmentValue = (s: Priced): number =>
  Math.max(s.codAmount, s.declaredValue ?? 0, s.wholeAmount ?? 0);

export const isOnLeave = ({ leaves }: CourierPresence, day: string): boolean =>
  leaves.some(({ from, to }) => from <= day && day <= to);

/** كم يوم عمل بقيت مع المندوب، واليوم منها */
export const daysKept = (s: Pick<HeldShipment, "outOn">, { calendar, today }: Workplace): number =>
  workDayNumber(s.outOn, today, calendar);

/** لا تدخل قائمة الزيارات مهما بقي من مدتها */
export function blockedFromVisit(
  s: HeldShipment,
  { rules }: Pick<Workplace, "rules">,
): ReturnReason | null {
  if (s.returnDecided || s.direction === "return" || s.failureReason === "stopped_by_merchant") {
    return "return_decided";
  }
  if (s.failureReason === "damaged_or_missing" || s.failureReason === "wrong_content") {
    return "needs_case";
  }
  if (s.failureReason === "no_code") return "no_code";
  // التأجيل موعد طلبه الزبون، لا زيارة فشلت
  if (s.hasFailed && s.postponedTo === null && s.attempts >= rules.maxVisits) return "visits_used";
  return null;
}

/** سبب عودتها إلى المخزن في إقفال اليوم، أو null إذا جاز بقاؤها مع المندوب */
export function mustReturn(
  s: HeldShipment,
  courier: CourierPresence,
  place: Workplace,
): ReturnReason | null {
  const blocked = blockedFromVisit(s, place);
  if (blocked) return blocked;
  const { rules, calendar, today } = place;
  if (shipmentValue(s) > rules.keepValue) return "high_value";
  const lastDay = rules.keepDays + (s.extended ? 1 : 0);
  if (daysKept(s, place) >= lastDay) return "time_over";
  if (
    s.postponedTo &&
    workDayNumber(s.outOn, dueWorkDay(s.postponedTo, calendar), calendar) > lastDay
  ) {
    return "postponed_too_far";
  }
  const next = nextWorkDay(today, calendar);
  if (!courier.isActive || isOnLeave(courier, next)) return "courier_leaves";
  if (daysBetween(today, next) > 2) return "long_holiday";
  return null;
}

/** هل تدخل قائمة المندوب اليوم؟ المؤجل يدخلها في يوم موعده فقط */
export const isDueToday = (s: HeldShipment, place: Workplace): boolean =>
  blockedFromVisit(s, place) === null &&
  (s.postponedTo === null || dueWorkDay(s.postponedTo, place.calendar) <= place.today);

/**
 * أيام تأجيلها كلها حتى اليوم. الموعد الذي لم يحل بعد يُحسب منه ما مضى فقط،
 * فتقديمه أو تغييره لا يُحسب تأجيلاً ثانياً.
 */
export const postponedSoFar = (
  { postponedDays, postponedTo }: { postponedDays: number; postponedTo: string | null },
  today: string,
): number =>
  postponedDays - (postponedTo === null ? 0 : Math.max(0, daysBetween(today, postponedTo)));

/** آخر موعد يُقبل لها، أو null إذا انتهت أيام تأجيلها */
export function postponeUntil(
  s: { postponedDays: number; postponedTo: string | null },
  { rules, today }: Pick<Workplace, "rules" | "today">,
): string | null {
  const left = rules.postponeDays - postponedSoFar(s, today);
  return left > 0 ? addDays(today, left) : null;
}

/** ما ثُبّت بقاؤه مع المندوب في هذا الإقفال */
export interface KeptSoFar {
  count: number;
  total: number;
}
/** null إذا اتسعت حدود المندوب لهذه الشحنة أيضاً */
export function overKeepLimit(kept: KeptSoFar, value: number, rules: WorkRules): string | null {
  if (kept.count + 1 > rules.keepCount) {
    return `بقي معه ${formatNumber(kept.count)}، وهو الحد. تعود هذه إلى المخزن`;
  }
  if (kept.total + value > rules.keepTotal) {
    return `قيمة الباقي معه تتجاوز ${formatMoney(rules.keepTotal)}. تعود هذه إلى المخزن`;
  }
  return null;
}
