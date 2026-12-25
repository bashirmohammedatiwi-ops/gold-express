import { describe, expect, test } from "vitest";
import { type AdvanceFacts, advanceCeiling, mostInTransit, splitRepayment } from "./advances.ts";
import { INITIAL_WORK_RULES } from "./work-rules.ts";

/** كل شحنة 50,000 وأجرتها 5,000: عشرون مسلّمة لم يصل مالها، وأربعون قيد التوصيل */
const USUAL: AdvanceFacts = {
  proven: 1_000_000,
  unproven: 0,
  inTransit: 2_000_000,
  fees: 300_000,
  owes: 0,
  returnRate: 20,
};
const ceiling = (over: Partial<AdvanceFacts> = {}) =>
  advanceCeiling({ ...USUAL, ...over }, INITIAL_WORK_RULES);

describe("السقف كما في وثيقة المال", () => {
  test.each([
    ["70% من المسلّم و30% من قيد التوصيل، ناقص الأجور", {}, 1_000_000],
    ["عليه 60,000", { owes: 60_000 }, 940_000],
    ["نسبة راجعه 35%", { returnRate: 35 }, 700_000],
    ["خمس من المسلّمة دُفعت له عند التسليم", { proven: 750_000, fees: 275_000 }, 850_000],
    ["رجعت واحدة من الأربعين", { inTransit: 1_950_000, fees: 295_000 }, 990_000],
    [
      "أربعون من مئة شحنة بـ 150,000",
      { proven: 0, inTransit: 6_000_000, fees: 200_000 },
      1_600_000,
    ],
    ["بلا إثبات كامل يُحسب المسلّم بـ 30%", { proven: 0, unproven: 1_000_000 }, 600_000],
    ["لا شحنات", { proven: 0, inTransit: 0, fees: 0 }, 0],
    ["لا ينزل تحت الصفر", { owes: 9_000_000 }, 0],
    ["إلى الألف الأدنى", { owes: 250 }, 999_000],
  ])("%s", (_, over, expected) => {
    expect(ceiling(over)).toBe(expected);
  });

  test("من قيد التوصيل خمسة أيام من تسليمه فقط", () => {
    expect(mostInTransit(240)).toBe(40);
    expect(mostInTransit(0)).toBe(0);
  });
});

describe("التسديد كما في وثيقة المال", () => {
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const shipments = (count: number) => Array.from({ length: count }, () => 45_000);
  const split = (count: number, over: Partial<Parameters<typeof splitRepayment>[1]> = {}) =>
    sum(splitRepayment(shipments(count), { owes: 0, share: 70, remaining: 1_000_000, ...over }));

  test("وصل مال العشرين، ثم ثلاثين غيرها", () => {
    expect(split(20)).toBe(630_000);
    expect(split(30, { remaining: 370_000 })).toBe(370_000);
  });
  test("100% بعد أن نقص سقفه: لا يأخذ أكثر من الباقي", () => {
    expect(split(10, { share: 100, remaining: 370_000 })).toBe(370_000);
  });
  test("ما عليه يُسدد قبل السلفة", () => {
    expect(splitRepayment(shipments(2), { owes: 45_000, share: 70, remaining: 100_000 })).toEqual([
      0, 31_500,
    ]);
  });
  test("إلى 250 الأدنى، ومبلغ صغير لا يُؤخذ منه شيء", () => {
    const rest = { owes: 0, share: 70, remaining: 100_000 };
    expect(splitRepayment([1_250, 250], rest)).toEqual([750, 0]);
  });
});
