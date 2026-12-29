/** تاجر يخف قبل أن يتوقف: يُقاس بما اعتاده هو، لا بحد واحد لكل التجار */

/** كل أسبوع سبعة أيام تنتهي بيوم السؤال، فالأخير مكتمل مثل غيره */
export const ACTIVITY_WEEKS = 12;
/** ما قبل الأسبوع الأخير، ومنه يُعرف المعتاد */
const USUAL_FROM = 8;
/** من يرسل أقل منها في الأسبوع لا يُعرف له معتاد */
const LEAST_USUAL = 4;
/** يوم عطلة أو يومان ليسا خبراً */
const LEAST_SILENCE = 3;
/** غاب أكثر من ثلاثة أضعاف ما بين شحنتين له */
const TIMES_ITS_GAP = 3;

export type Fading =
  { kind: "silent"; usual: number; days: number } | { kind: "fewer"; usual: number; last: number };

const middleOf = (counts: readonly number[]): number => {
  const sorted = counts.toSorted((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
};

/**
 * المعتاد أوسط ثمانية أسابيع، فلا يرفعه أسبوع عروض ولا يخفضه أسبوع عيد.
 * weeks: كم أرسل في كل أسبوع، الأقدم أولاً. silentDays: كم يوماً مضى على آخر شحنة.
 */
export function fadingOf(weeks: readonly number[], silentDays: number | null): Fading | null {
  const usual = middleOf(weeks.slice(0, -1).slice(-USUAL_FROM));
  if (usual < LEAST_USUAL || silentDays === null) return null;
  const longest = Math.max(LEAST_SILENCE, Math.ceil((7 * TIMES_ITS_GAP) / usual));
  if (silentDays >= longest) return { kind: "silent", usual, days: silentDays };
  const last = weeks.at(-1) ?? 0;
  return last * 2 <= usual ? { kind: "fewer", usual, last } : null;
}
