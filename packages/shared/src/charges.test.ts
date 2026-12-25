import { describe, expect, test } from "vitest";
import {
  compensationChargedLines,
  instalmentCount,
  isBeforeDebt,
  mostPerMonth,
  remainingOf,
  shortageChargedLines,
  stageOfDebt,
} from "./charges.ts";
import { isBalanced } from "./money.ts";

describe("ما على الموظف", () => {
  test("القسط لا يتجاوز خُمس أجر الشهر", () => {
    expect(mostPerMonth(600_000)).toBe(120_000);
    expect(mostPerMonth(599_999)).toBe(119_999);
    expect(instalmentCount(45_000, 20_000)).toBe(3);
  });

  test("المتبقي بعد ما دفعه وما سقط عنه، وما زاد يعود إليه", () => {
    const debt = { amount: 45_000, relieved: 0, paid: 20_000 };
    expect(remainingOf(debt)).toBe(25_000);
    expect(stageOfDebt(debt)).toBe("instalments");
    expect(stageOfDebt({ ...debt, relieved: 25_000 })).toBe("settled");
    expect(stageOfDebt({ ...debt, relieved: 45_000 })).toBe("refund");
    expect(remainingOf({ ...debt, relieved: 45_000 })).toBe(-20_000);
  });

  test("لا دين قبل موافقته المكتوبة", () => {
    expect(isBeforeDebt("consent")).toBe(true);
    expect(isBeforeDebt("instalments")).toBe(false);
  });
});

describe("قيوده", () => {
  test("جزء من النقص عليه والباقي على الشركة", () => {
    const lines = shortageChargedLines("a", 1, 10_000, 4_000);
    expect(isBalanced(lines)).toBe(true);
    expect(lines.map(({ account, change }) => [account, change])).toEqual([
      ["employee_debt", 4_000],
      ["difference_expense", 6_000],
      ["difference", -10_000],
    ]);
    expect(shortageChargedLines("a", 1, 10_000, 10_000)).toHaveLength(2);
  });

  test("تحميله تعويضاً يقابله استرداد باسم الفرع", () => {
    expect(isBalanced(compensationChargedLines("a", 1, 45_000))).toBe(true);
  });
});
