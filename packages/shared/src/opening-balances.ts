/**
 * بعد نقل الفرع: متى يحق للتاجر أن يعترض، ومن يوافق على تصحيح رصيده.
 * ما نُقل لا يُعدّل: كل تصحيح سطر جديد بتاريخ يومه، فيصح ولو كان الأول قد دُفع.
 */
const DAY = 86_400_000;

/** بعدها يفتح تذكرة عادية، ولا يسقط حقه */
export const OPENING_OBJECTION_DAYS = 30;
/** بعدها كل تصحيح للمدير العام وحده */
export const LATE_CORRECTION_DAYS = 60;
/** الشك لصالح التاجر، حتى هذا المجموع لكل اعتراضاته. وفوقه يقرر المدير العام */
export const DOUBT_LIMIT = 100_000;

export const objectUntil = (openedAt: Date): Date =>
  new Date(openedAt.getTime() + OPENING_OBJECTION_DAYS * DAY);
export const isLateCorrection = (openedAt: Date, now: Date): boolean =>
  now.getTime() - openedAt.getTime() > LATE_CORRECTION_DAYS * DAY;

/** ما يقوله التاجر عن سطر. null في line: لم يجده في كشفه أصلاً */
export function objectionDifference(line: number | null, said: number): number {
  return said - (line ?? 0);
}
export function objectionProblem(line: number | null, said: number): string | null {
  if (line === null) return said > 0 ? null : "اكتب المبلغ الذي لك";
  if (said === line) return "هذا هو المبلغ المكتوب";
  if (line < 0 && said > 0) return "إذا لا دين عليك فاكتب صفراً";
  if (line > 0 && said < 0) return "إذا لا حق لك في هذا السطر فاكتب صفراً";
  return null;
}

/** ما قُبل من الاعتراض: بينه وبين الصفر، فلا تزيد الإدارة على ما طلبه */
export const isWithin = (accepted: number, difference: number): boolean =>
  difference > 0
    ? accepted >= 0 && accepted <= difference
    : accepted <= 0 && accepted >= difference;

/** ما قُبل بلا وثيقة، ومعه ما قُبل قبله كذلك */
export const needsGeneralManager = (withoutProof: number): boolean => withoutProof > DOUBT_LIMIT;
