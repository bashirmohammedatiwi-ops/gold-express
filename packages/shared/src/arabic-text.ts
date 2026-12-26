/** الكلمة الواحدة يكتبها الناس بأكثر من شكل. يوحّدها للمقارنة، لا للعرض */
import { toLatinDigits } from "./phone.ts";

/** لا يغيّر الطول، فيبقى موضع كل كلمة كما في النص الأصلي */
export const simplify = (text: string): string =>
  toLatinDigits(text)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
