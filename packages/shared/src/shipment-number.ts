import { normalizeIraqiMobile } from "./phone.ts";

/** رقم الشحنة. خوارزمية Damm: تكشف كل خطأ في رقم واحد وكل تبديل بين رقمين متجاورين */
const DAMM = [
  "0317598642",
  "7092154863",
  "4206871359",
  "1750983426",
  "6123045978",
  "3674209581",
  "5869720134",
  "8945362017",
  "9438617205",
  "2581436790",
];

function dammDigit(digits: string): string {
  let state = 0;
  for (const digit of digits) state = Number(DAMM[state]?.[Number(digit)]);
  return String(state);
}

/** تسعة أرقام متسلسلة وبعدها خانة تحقق */
export function shipmentNumber(sequence: number): string {
  const body = String(100_000_000 + sequence);
  return body + dammDigit(body);
}

/** ما رجع من شحنة يحمل رقمها وترتيبه، فيُعرف أصله من ملصقه */
export const partNumber = (number: string, order: number): string => `${number}-R${order}`;
/** قطع رجعت من طلب وصل بعضه: لا يدفع عنها أحد، فلا نكتب «مدفوع» بجانبها */
export const isPart = (number: string): boolean => /-R\d+$/.test(number);

/** هاتف من كل عشرة تصح خانة تحققه أيضاً، فمن بحث بهاتف زبونه لم يجد شيئاً */
export function isShipmentNumber(text: string): boolean {
  if (normalizeIraqiMobile(text)) return false;
  const digits = /^(\d{10,})(-R[1-9]\d?)?$/.exec(text)?.[1];
  return digits !== undefined && dammDigit(digits) === "0";
}

/** رمز الكيس. يبدأ بحرف، فلا يختلط برقم شحنة عند المسح */
export function bagCode(sequence: number): string {
  const body = String(100_000 + sequence);
  return `K${body}${dammDigit(body)}`;
}

export const isBagCode = (text: string): boolean =>
  /^K\d{7,}$/.test(text) && dammDigit(text.slice(1)) === "0";
