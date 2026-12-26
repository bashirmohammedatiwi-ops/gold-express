/** الكلمة الواحدة يكتبها الناس بأكثر من شكل. يوحّدها للمقارنة، لا للعرض */
import { toLatinDigits } from "./phone.ts";

/** نص يُبحث عنه بحروفه: القوس والنجمة فيه ليسا من لغة البحث */
export const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** لا يغيّر الطول، فيبقى موضع كل كلمة كما في النص الأصلي */
export const simplify = (text: string): string =>
  toLatinDigits(text)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
