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

export const isShipmentNumber = (text: string): boolean =>
  /^\d{10,}$/.test(text) && dammDigit(text) === "0";

/** رمز الكيس. يبدأ بحرف، فلا يختلط برقم شحنة عند المسح */
export function bagCode(sequence: number): string {
  const body = String(100_000 + sequence);
  return `K${body}${dammDigit(body)}`;
}

export const isBagCode = (text: string): boolean =>
  /^K\d{7,}$/.test(text) && dammDigit(text.slice(1)) === "0";
