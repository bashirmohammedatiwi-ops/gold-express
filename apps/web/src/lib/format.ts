const LOCALE = "ar-IQ-u-nu-latn";
const TIME_ZONE = "Asia/Baghdad";

const dateTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
});
const number = new Intl.NumberFormat(LOCALE);

export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));
export const formatNumber = (value: number): string => number.format(value);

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
