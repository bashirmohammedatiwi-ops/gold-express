import { describe, expect, it } from "vitest";
import { approvalFor, type Claim, reaches, suggestFor } from "./compensation.ts";
import { compensationLines, isBalanced } from "./money.ts";
import { INITIAL_WORK_RULES } from "./work-rules.ts";

describe("كم ندفع", () => {
  const parcel = { codAmount: 50_000, declaredValue: 60_000, wholeAmount: null, fee: 5000 };
  it("في الذهاب ما كان التاجر سيستلمه", () => {
    expect(suggestFor(parcel, false)).toEqual({
      reason: "lost",
      basis: "collected",
      amount: 45_000,
    });
  });
  it("في الرجوع القيمة المعلنة", () => {
    expect(suggestFor(parcel, true)).toMatchObject({ basis: "declared", amount: 60_000 });
  });
  it("بلا مبلغ القيمة المعلنة، ثم الفاتورة", () => {
    const paid = { ...parcel, codAmount: 0 };
    expect(suggestFor(paid, false)).toMatchObject({ basis: "declared", amount: 60_000 });
    expect(suggestFor({ ...paid, declaredValue: null }, false)).toMatchObject({
      basis: "invoice",
      amount: null,
    });
  });
});

describe("من يوافق", () => {
  const claim = (over: Partial<Claim>) =>
    approvalFor(
      { amount: 45_000, monthTotal: 0, isMass: false, involvesManager: false, ...over },
      INITIAL_WORK_RULES,
    );
  it.each([
    [{ amount: 100_000 }, "branch", 1],
    [{ amount: 100_001 }, "region", 1],
    [{ amount: 500_000 }, "region", 1],
    [{ amount: 500_001 }, "company", 2],
    [{ isMass: true }, "company", 2],
    [{ monthTotal: 955_000 }, "branch", 1],
    [{ monthTotal: 955_001 }, "company", 1],
    [{ involvesManager: true }, "company", 1],
  ] as const)("%o يحتاج %s و%i", (over, scope, people) => {
    expect(claim(over)).toEqual({ scope, people });
  });
  it("الأعلى يوافق عن الأدنى، لا العكس", () => {
    expect(reaches("company", "branch")).toBe(true);
    expect(reaches("branch", "region")).toBe(false);
  });
});

it("ت1 وت5 وت6 متوازنة", () => {
  expect(isBalanced(compensationLines(1, 2, 45_000, false))).toBe(true);
  expect(isBalanced(compensationLines(1, 2, 5000, true))).toBe(true);
  expect(isBalanced(compensationLines(1, 2, -45_000, false))).toBe(true);
});
