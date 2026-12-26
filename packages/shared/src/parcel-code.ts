import { toLatinDigits } from "./phone.ts";

/** ما مُسح أو كُتب باليد: أرقام عربية ومسافات تأتي معه، ومن بعض الماسحات */
export const normalizeCode = (code: string): string =>
  toLatinDigits(code).replace(/\s/g, "").toUpperCase();
