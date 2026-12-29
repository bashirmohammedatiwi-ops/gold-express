/**
 * ما صارت إليه الشحنة، حين تُعدّ الشحنات. كل شحنة في واحد منها فقط، فمجموعها كل الشحنات.
 * الجزئي وما تعذّر تسليمه منفصلان عن الواصل والراجع، فلا يُحسب أحدهما على الآخر.
 */
export const OUTCOMES = {
  delivered: "سُلّمت كلها",
  partial: "سُلّم جزء منها",
  returned: "أُعيدت للتاجر",
  returning: "في طريق الرجوع",
  failed: "تعذّر تسليمها",
  waiting: "لم تُسلّم بعد",
  dropped: "ملغاة أو مفقودة",
} as const;
export type Outcome = keyof typeof OUTCOMES;
export const OUTCOME_CODES = Object.keys(OUTCOMES) as [Outcome, ...Outcome[]];
