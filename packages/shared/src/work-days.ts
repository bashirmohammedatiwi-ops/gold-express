/** أيام عمل الفرع. كل يوم نص بصيغة 2026-01-31 بتوقيت بغداد، فلا تدخل الساعة في الحساب */

export interface WorkCalendar {
  /** أيام العطلة الأسبوعية، والأحد 0 */
  daysOff: readonly number[];
  /** عطل بتاريخها */
  holidays: readonly string[];
}

export const WEEKDAYS = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
] as const;

const DAY = 86_400_000;
export const addDays = (day: string, count: number): string =>
  new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);

export const isWorkDay = (day: string, { daysOff, holidays }: WorkCalendar): boolean =>
  !daysOff.includes(new Date(day).getUTCDay()) && !holidays.includes(day);

/** أول يوم عمل بعد هذا اليوم. حده سنة، فلا يعلق إذا كانت كل الأيام عطلاً */
export function nextWorkDay(day: string, calendar: WorkCalendar): string {
  let next = addDays(day, 1);
  for (let i = 0; i < 366 && !isWorkDay(next, calendar); i++) next = addDays(next, 1);
  return next;
}

/** موعد في عطلة ينتقل إلى أول يوم عمل */
export const dueWorkDay = (day: string, calendar: WorkCalendar): string =>
  isWorkDay(day, calendar) ? day : nextWorkDay(day, calendar);

/** ترتيب اليوم بين أيام العمل منذ البداية. يوم البداية هو الأول ولو كان عطلة */
export function workDayNumber(from: string, to: string, calendar: WorkCalendar): number {
  let number = 1;
  for (let i = 1; i <= daysBetween(from, to); i++) {
    if (isWorkDay(addDays(from, i), calendar)) number++;
  }
  return number;
}
