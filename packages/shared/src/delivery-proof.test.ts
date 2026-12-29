import { describe, expect, test } from "vitest";
import { type CodeWay, isProven, type ProofNeed, proofNeed } from "./delivery-proof.ts";
import { INITIAL_WORK_RULES } from "./work-rules.ts";

describe("ما يُطلب عند التسليم", () => {
  test.each<[string, number, number | null, boolean, ProofNeed]>([
    ["حتى 500,000 لا شيء", 500_000, null, false, "none"],
    ["فوقها رمز أو صورة", 500_250, null, false, "code_or_photo"],
    ["حتى 1,000,000 تكفي الصورة", 1_000_000, null, false, "code_or_photo"],
    ["فوقه رمز فقط", 1_000_250, null, false, "code"],
    ["تاجر «عند التسليم» مهما كان المبلغ", 20_000, null, true, "code_or_photo"],
    ["تاجر «عند التسليم» فوق المليون", 1_200_000, null, true, "code"],
    ["مدفوعة مسبقاً مهما كانت قيمتها", 0, 40_000, false, "code_or_photo"],
    ["مدفوعة مسبقاً وقيمتها فوق المليون", 0, 1_500_000, false, "code"],
    ["مبلغها 300,000 وقيمتها 700,000: الأكبر", 300_000, 700_000, false, "code_or_photo"],
  ])("%s", (_name, codAmount, declaredValue, isPaidEarly, need) => {
    expect(
      proofNeed(
        { codAmount, codUsd: 0, declaredValue, wholeAmount: null, isPaidEarly },
        INITIAL_WORK_RULES,
      ),
    ).toBe(need);
  });

  test("مبلغها بالدولار ليست مدفوعة، فيحكم فيها ما أُعلن من قيمتها بالدينار", () => {
    const need = (declaredValue: number) =>
      proofNeed(
        { codAmount: 0, codUsd: 100, declaredValue, wholeAmount: null, isPaidEarly: false },
        INITIAL_WORK_RULES,
      );
    expect([130_000, 700_000, 1_300_000].map(need)).toEqual(["none", "code_or_photo", "code"]);
  });

  test.each<[ProofNeed, CodeWay | null, boolean, boolean]>([
    ["none", null, false, true],
    ["code_or_photo", null, false, false],
    ["code_or_photo", null, true, true],
    ["code_or_photo", "customer", false, true],
    ["code", null, true, false],
    ["code", "customer", false, true],
    ["code", "owner", false, true],
    // الرمز البديل معه صورة دائماً
    ["code", "substitute", false, false],
    ["code", "substitute", true, true],
    ["code_or_photo", "substitute", false, false],
  ])("%s، والرمز %s، وصورة %s: %s", (need, code, hasPhoto, enough) => {
    expect(isProven(need, { code, hasPhoto })).toBe(enough);
  });
});
