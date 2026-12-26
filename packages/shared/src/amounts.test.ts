import { describe, expect, test } from "vitest";
import { backText, limitPassed, passesRule } from "./amounts.ts";

const limits = { discountPerShipment: 10_000, discountPerDay: 100_000 };
const over = (onShipment: number, today: number, cut: number) =>
  limitPassed(limits, { onShipment, today }, cut);

describe("حد التخفيض", () => {
  test("يُقارن مجموع ما خُفّض على الشحنة، والحد نفسه مقبول", () => {
    expect(over(0, 0, 10_000)).toBeNull();
    expect(over(6000, 6000, 5000)).toBe("shipment");
  });
  test("ومجموع اليوم على كل شحناته", () => {
    expect(over(0, 90_000, 10_000)).toBeNull();
    expect(over(0, 90_250, 10_000)).toBe("day");
  });
  test("الزيادة ليست تخفيضاً", () => {
    expect(over(10_000, 100_000, -5000)).toBeNull();
  });
});

describe("موافقة سابقة من التاجر", () => {
  test("تُحسب من مبلغ الشحنة الأول، والنسبة نفسها مقبولة", () => {
    expect(passesRule(90, 50_000, 45_000)).toBe(true);
    expect(passesRule(90, 50_000, 44_750)).toBe(false);
    expect(passesRule(null, 50_000, 49_000)).toBe(false);
  });
});

test.each([
  [1, "قطعة واحدة: حذاء"],
  [2, "قطعتان: حذاء"],
  [3, "3 قطع: حذاء"],
  [11, "11 قطعة: حذاء"],
])("ما يرجع، والعدد %i", (pieces, text) => {
  expect(backText({ kind: "partial", pieces, what: "حذاء" })).toBe(text);
});
