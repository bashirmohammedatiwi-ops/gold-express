/** يحوّل الأرقام العربية والفارسية إلى 0-9 */
export function toLatinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** يوحّد رقم الموبايل العراقي إلى الشكل 07XXXXXXXXX، أو يرجع null إذا كان غير صالح */
export function normalizeIraqiMobile(value: string): string | null {
  const digits = toLatinDigits(value)
    .replace(/[\s\-().]/g, "")
    .replace(/^(\+|00)?964/, "")
    .replace(/^0/, "");
  return /^7\d{9}$/.test(digits) ? `0${digits}` : null;
}

/** 0770•••4567 */
export const maskPhone = (phone: string): string =>
  phone.length < 8 ? "•".repeat(phone.length) : `${phone.slice(0, 4)}•••${phone.slice(-4)}`;
