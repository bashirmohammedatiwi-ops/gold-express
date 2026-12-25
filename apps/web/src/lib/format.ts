const LOCALE = "ar-IQ-u-nu-latn";
const TIME_ZONE = "Asia/Baghdad";

const dateTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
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
const date = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
});
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
const number = new Intl.NumberFormat(LOCALE);

export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));
export const formatDate = (iso: string): string => date.format(new Date(iso));
export const formatDay = (date: Date): string => day.format(date);
/** لأيام بصيغة 2026-01-31 */
export const formatWeekday = (on: string): string => weekday.format(new Date(on));
export const formatNumber = (value: number): string => number.format(value);
export const formatMoney = (dinars: number): string => `${number.format(dinars)} د.ع`;

/** اليوم بتوقيت بغداد بعد عدد من الأيام، بصيغة حقول التاريخ */
export const isoDate = (daysFromNow = 0): string =>
  isoDay.format(Date.now() + daysFromNow * 86_400_000);

/** «اليوم 9:15» أو «أمس 6:05»، وما قبلهما بالتاريخ */
export function formatMoment(iso: string): string {
  const moment = new Date(iso);
  const on = isoDay.format(moment);
  if (on === isoDate()) return `اليوم ${time.format(moment)}`;
  if (on === isoDate(-1)) return `أمس ${time.format(moment)}`;
  return dateTime.format(moment);
}

/** حصة من واحد كنسبة مئوية. ما لم يُقس بعد شرطة لا صفر */
export const formatShare = (share: number | null): string =>
  share === null ? "-" : `${Math.round(share * 100)}%`;

export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return "جهاز غير معروف";
  const system =
    [
      [/iPhone|iPad/, "iPhone"],
      [/Android/, "Android"],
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
