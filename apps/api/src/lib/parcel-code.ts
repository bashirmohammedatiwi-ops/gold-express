/** أرقام عربية ومسافات تأتي مع الكتابة باليد أو من بعض الماسحات */
export const normalizeCode = (code: string): string =>
  code
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/\s/g, "")
    .toUpperCase();
