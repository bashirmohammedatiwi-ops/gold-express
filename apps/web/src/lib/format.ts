import {
  formatDate,
  formatDateTime,
  formatNumber,
  isoDayOf,
  LOCALE,
  TIME_ZONE,
} from "@dahab/shared";

export {
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatShare,
} from "@dahab/shared";

const time = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
});
const weekday = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", weekday: "long" });

export const formatTime = (at: Date | number): string => time.format(at);
export const formatDay = (date: Date): string => day.format(date);
/** لأيام بصيغة 2026-01-31 */
export const formatWeekday = (on: string): string => weekday.format(new Date(on));

/** المبلغ المخفي عمّن يعدّ النقد يظهر بعد عدّه */
export const amountText = (amount: number | null): string =>
  amount === null ? "بعد العدّ" : formatNumber(amount);

/** اليوم بتوقيت بغداد بعد عدد من الأيام، بصيغة حقول التاريخ */
export const isoDate = (daysFromNow = 0): string =>
  isoDayOf(new Date(Date.now() + daysFromNow * 86_400_000));

const thisYearMoment = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
});
const isThisYear = (on: string): boolean => on.slice(0, 4) === isoDate().slice(0, 4);

/** «اليوم 9:15» أو «أمس 6:05» أو «غداً 1:40»، وغيرها بالتاريخ. السنة لغير هذه السنة وحدها */
export function formatMoment(iso: string): string {
  const moment = new Date(iso);
  const on = isoDayOf(moment);
  if (on === isoDate()) return `اليوم ${time.format(moment)}`;
  if (on === isoDate(-1)) return `أمس ${time.format(moment)}`;
  if (on === isoDate(1)) return `غداً ${time.format(moment)}`;
  return isThisYear(on) ? thisYearMoment.format(moment) : formatDateTime(iso);
}

const dayAndMonth = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
});
const monthAndYear = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});
/** «29 كانون الأول»، ولو كان اليوم. لزر أو عنوان يسمّي يوماً بعينه */
export const calendarDay = (on: string): string => dayAndMonth.format(new Date(on));

/** «كانون الثاني 2026». لأول يوم في الشهر */
export const formatMonth = (firstDay: string): string => monthAndYear.format(new Date(firstDay));

/** «اليوم» أو «أمس» أو «غداً»، وغيرها «27 كانون الأول». لأيام بصيغة 2026-01-31 */
export function namedDay(on: string): string {
  if (on === isoDate()) return "اليوم";
  if (on === isoDate(-1)) return "أمس";
  if (on === isoDate(1)) return "غداً";
  return calendarDay(on);
}

/** بعد «إلى»: «الغد» لا «غداً» */
export const toDay = (on: string): string => (on === isoDate(1) ? "الغد" : namedDay(on));

/** يوم في قائمة أو حقل، من تاريخ أو من وقت: كما في namedDay، ومعه السنة إذا لم تكن هذه السنة */
export function dayText(at: string): string {
  const on = at.includes("T") ? isoDayOf(new Date(at)) : at;
  return isThisYear(on) ? namedDay(on) : formatDate(on);
}

/** «أمس»، أو «يوم 25 كانون الأول». لجملة عن يوم مضى */
export const pastDay = (on: string): string => (on === isoDate(-1) ? "أمس" : `يوم ${namedDay(on)}`);

/** «غداً»، أو «يوم 3 كانون الثاني». لجملة عن يوم قادم */
export const comingDay = (on: string): string =>
  on === isoDate(1) ? "غداً" : `يوم ${namedDay(on)}`;

const duration = (hours: number): string =>
  hours < 48 ? formatUnit(hours, "hour") : formatUnit(Math.round(hours / 24), "day");
const formatUnit = (value: number, unit: "minute" | "hour" | "day"): string =>
  new Intl.NumberFormat(LOCALE, { style: "unit", unit, unitDisplay: "long" }).format(value);

/** مدة تُقرأ ولا تُحسب: دقائق حتى ساعتين، ثم «3.5 ساعة»، ثم أيام */
export function formatSpan(minutes: number): string {
  if (minutes < 1) return "أقل من دقيقة";
  if (minutes < 120) return formatUnit(Math.round(minutes), "minute");
  if (minutes < 48 * 60) return formatUnit(Math.round(minutes / 30) / 2, "hour");
  return formatUnit(Math.round(minutes / 720) / 2, "day");
}

/** «باقي 19 ساعة» أو «متأخر 3 ساعات». past كلمة ما فات موعده */
export function formatDeadline(iso: string, past = "متأخر"): string {
  const hours = (new Date(iso).getTime() - Date.now()) / 3_600_000;
  const word = hours > 0 ? "باقي" : past;
  const whole = Math.floor(Math.abs(hours));
  if (whole > 0) return `${word} ${duration(whole)}`;
  const minutes = Math.floor(Math.abs(hours) * 60);
  return minutes > 0 ? `${word} ${formatUnit(minutes, "minute")}` : "حان وقتها";
}

export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "هاتف غير معروف";
  const app = userAgent.match(/^DahabExpress\/\S+ \((\w+)\)/)?.[1];
  if (app) return app === "iOS" ? "هاتف آيفون" : "هاتف أندرويد";
  const system =
    [
      [/iPhone|iPad/, "آيفون"],
      [/Android/, "أندرويد"],
      [/Mac OS/, "Mac"],
      [/Windows/, "Windows"],
      [/Linux/, "Linux"],
    ].find(([pattern]) => (pattern as RegExp).test(userAgent))?.[1] ?? "جهاز آخر";
  const browser =
    [
      [/Edg\//, "Edge"],
      [/Firefox\//, "Firefox"],
      [/Chrome\//, "Chrome"],
      [/Safari\//, "Safari"],
    ].find(([pattern]) => (pattern as RegExp).test(userAgent))?.[1] ?? "متصفح";
  return `${browser} على ${system}`;
}

const NOON = 12;
/** «9 صباحاً». الساعة من 0 إلى 24 كما تُحفظ في الإعدادات، ولا يقرأ أحد «21» */
export function hourText(hour: number): string {
  if (hour === NOON) return "12 ظهراً";
  return `${formatNumber(hour % NOON || NOON)} ${hour % 24 < NOON ? "صباحاً" : "مساءً"}`;
}
