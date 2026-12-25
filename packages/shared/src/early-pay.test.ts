import { expect, test } from "vitest";
import { type EarlyPayFacts, suggestEarlyPay } from "./early-pay.ts";
import { INITIAL_WORK_RULES } from "./work-rules.ts";

const GOOD: EarlyPayFacts = {
  daysWithUs: 90,
  delivered: 100,
  net: 4_507_000,
  finished: 300,
  returned: 60,
  longestDebtDays: 7,
};
const suggest = (over: Partial<EarlyPayFacts> = {}) =>
  suggestEarlyPay({ ...GOOD, ...over }, INITIAL_WORK_RULES);
const unmet = (over: Partial<EarlyPayFacts>) =>
  suggest(over)
    .conditions.filter(({ isMet }) => !isMet)
    .map(({ code }) => code);

test("على الحد تماماً مناسب، والسقف متوسط يومين بلا كسور الألف", () => {
  expect(suggest()).toMatchObject({ verdict: "suitable", ceiling: 300_000 });
});

test("السقف المقترح لا يزيد على مليون ولا ينزل تحت الصفر", () => {
  expect(suggest({ net: 90_000_000 }).ceiling).toBe(1_000_000);
  expect(suggest({ net: -50_000 }).ceiling).toBe(0);
});

test.each([
  ["daysWithUs", { daysWithUs: 89 }],
  ["delivered", { delivered: 99 }],
  ["returnRate", { returned: 61 }],
  ["debtDays", { longestDebtDays: 8 }],
] as const)("شرط واحد ناقص يكفي: %s", (code, over) => {
  expect(suggest(over).verdict).toBe("not_now");
  expect(unmet(over)).toEqual([code]);
});

test("تاجر بلا شحنات منتهية لا يُحكم عليه", () => {
  expect(suggest({ delivered: 0, finished: 0, returned: 0, net: 0 }).verdict).toBe("not_enough");
});
