/** درجة الزبون من نتائج طلباته السابقة. تساعد التاجر على القرار، ولا تمنع طلباً ولا تغيّر سعراً */

export const SCORE_LEVELS = {
  excellent: "ممتاز",
  good: "جيد",
  fair: "متوسط",
  call_first: "يُنصح بالاتصال قبل الإرسال",
  /** أعداد بلا درجة: طلباته قليلة */
  new: "زبون جديد",
  /** أعداد بلا درجة: كل ما لم يستلمه من تاجر واحد غيره */
  one_sided: "السجل غير كافٍ للدرجة",
  none: "لا طلبات سابقة",
} as const;
export type ScoreLevel = keyof typeof SCORE_LEVELS;
export const SCORE_LEVEL_CODES = Object.keys(SCORE_LEVELS) as [ScoreLevel, ...ScoreLevel[]];

/** أقل من هذا لا يكفي لدرجة */
const LEAST_ORDERS = 3;
const BANDS = [
  [90, "excellent"],
  [75, "good"],
  [50, "fair"],
] as const satisfies readonly (readonly [number, ScoreLevel])[];

export interface CustomerHistory {
  received: number;
  refused: number;
  unreached: number;
  /** الأحدث وزنه أكبر */
  receivedWeight: number;
  allWeight: number;
  isOneSided: boolean;
}
export interface CustomerScore {
  received: number;
  refused: number;
  unreached: number;
  /** من 100. null مع ما لا يكفي لدرجة */
  grade: number | null;
  level: ScoreLevel;
}

export function scoreOf(history: CustomerHistory): CustomerScore {
  const { received, refused, unreached, receivedWeight, allWeight, isOneSided } = history;
  const counts = { received, refused, unreached };
  const orders = received + refused + unreached;
  if (orders === 0) return { ...counts, grade: null, level: "none" };
  if (orders < LEAST_ORDERS) return { ...counts, grade: null, level: "new" };
  const grade = Math.floor((100 * receivedWeight) / allWeight);
  const band = BANDS.find(([from]) => grade >= from);
  if (band) return { ...counts, grade, level: band[1] };
  if (isOneSided) return { ...counts, grade: null, level: "one_sided" };
  return { ...counts, grade, level: "call_first" };
}
