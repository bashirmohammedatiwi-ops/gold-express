/** كتابة الأرقام والتواريخ بتوقيت بغداد. واحدة في الشاشة وفي الملف المنزّل */
export const LOCALE = "ar-IQ-u-nu-latn";
export const TIME_ZONE = "Asia/Baghdad";

const dateTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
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
export const formatNumber = (value: number): string => number.format(value);
export const formatMoney = (dinars: number): string => `${number.format(dinars)} د.ع`;

const clock = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "UTC",
  hour: "numeric",
  minute: "2-digit",
});
/** ساعة مكتوبة بأربع وعشرين كما تُقرأ في بقية الشاشات: 21 أو «21:00» تصير «9:00 م» */
export function formatClock(at: number | string): string {
  const [hour = 0, minute = 0] = String(at).split(":").map(Number);
  return clock.format(new Date(Date.UTC(2026, 0, 1, hour, minute)));
}

/** اليوم الذي تقع فيه اللحظة في بغداد، بصيغة 2026-01-31 */
export const isoDayOf = (moment: Date): string => isoDay.format(moment);

/** حصة من واحد كنسبة مئوية. ما لم يُقس بعد شرطة لا صفر */
export const formatShare = (share: number | null): string =>
  share === null ? "-" : `${Math.round(share * 100)}%`;
