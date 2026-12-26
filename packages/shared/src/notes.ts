/** فئات الدينار العراقي المتداولة، الأكبر أولاً */
export const NOTES = [50_000, 25_000, 10_000, 5_000, 1_000, 500, 250] as const;
export type Note = (typeof NOTES)[number];
/** كم ورقة من كل فئة */
export type NoteCounts = Partial<Record<`${Note}`, number>>;
export const totalOf = (notes: NoteCounts): number =>
  NOTES.reduce((sum, note) => sum + note * (notes[`${note}`] ?? 0), 0);
/** المبلغ بأقل عدد من الأوراق. يرفض ما لا تكفيه أصغر فئة */
export function notesOf(amount: number): NoteCounts {
  const counts: NoteCounts = {};
  let left = amount;
  for (const note of NOTES) {
    if (left >= note) counts[`${note}`] = Math.floor(left / note);
    left %= note;
  }
  if (left !== 0) throw new Error(`${amount} cannot be counted in notes`);
  return counts;
}
