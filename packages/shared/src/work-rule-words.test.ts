import { expect, test } from "vitest";
import { RULE_WORDS, ruleSentence, ruleValue, ruleWords } from "./work-rule-words.ts";
import { ruleChoices, WORK_RULE_CODES, WORK_RULES } from "./work-rules.ts";

test("كل رقم داخل جملة واحدة، ومعه ما يحدث بسببه", () => {
  expect(WORK_RULE_CODES.filter((code) => !RULE_WORDS[code])).toEqual([]);
  for (const code of WORK_RULE_CODES) {
    const { says, effect } = ruleWords(code);
    expect(says.split("{n}"), code).toHaveLength(2);
    expect(effect, code).toMatch(/\.$/);
  }
});

test("لكل رقم وحدة تُكتب بجانبه، أو كلمات يختارها", () => {
  for (const code of WORK_RULE_CODES) {
    const { as } = ruleWords(code);
    expect(Boolean(as) !== Boolean(ruleChoices(code)), code).toBe(true);
    // وحدة الحقل ووحدة الجملة من مكانين، فلا تختلفان
    expect(as === "money", code).toBe(WORK_RULES[code].unit === "د.ع");
    expect(as === "percent", code).toBe(WORK_RULES[code].unit.startsWith("%"));
  }
});

test("تُقرأ القيمة كما تُقال", () => {
  expect(ruleValue("payoutLimit", 2_000_000)).toBe("2,000,000 د.ع");
  expect(ruleValue("opensAt", 9)).toBe("9:00 ص");
  expect(ruleValue("closesAt", 21)).toBe("9:00 م");
  expect(ruleValue("keepDays", 1)).toBe("يوم واحد");
  expect(ruleValue("keepDays", 2)).toBe("يومين");
  expect(ruleValue("maxVisits", 3)).toBe("3 زيارات");
  expect(ruleValue("cashAnswerMinutes", 15)).toBe("15 دقيقة");
  expect(ruleValue("advanceRepay", 50)).toBe("50%");
  expect(ruleValue("goodsPhoto", 0)).toBe("لا نسأل عنها");
  expect(ruleSentence("closesAt")).toEqual(["ينتهي دوام الفرع الساعة ", ""]);
});
