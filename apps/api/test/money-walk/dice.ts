/** أصغر ورقة نقد */
export const STEP = 250;

/** أرقام تبدو عشوائية، والبذرة نفسها تعطيها نفسها */
export function dice(seed: number) {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
  const below = (count: number) => Math.floor(next() * count);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[below(items.length)];
    if (item === undefined) throw new Error("nothing to pick from");
    return item;
  };
  const chance = (share: number) => next() < share;
  /** مبلغ يمكن دفعه بالورق، من صفر إلى هذا الحد */
  const money = (most: number) => below(Math.floor(most / STEP) + 1) * STEP;
  /** صحيح في أكثر المرات، وناقص أو زائد في غيرها */
  const count = (right: number) => {
    if (chance(0.65)) return right;
    const off = pick([STEP, 1000, 5000, 25_000]);
    return Math.max(0, chance(0.6) ? right - off : right + off);
  };
  return { below, pick, chance, money, count };
}
