import { describe, expect, test } from "vitest";
import { counted, countedParts } from "./counting.ts";

describe("العدد ومعدوده", () => {
  test.each([
    [0, "0 شحنة"],
    [1, "شحنة واحدة"],
    [2, "شحنتان"],
    [3, "3 شحنات"],
    [10, "10 شحنات"],
    [11, "11 شحنة"],
    [102, "102 شحنة"],
    [103, "103 شحنات"],
    [927, "927 شحنة"],
  ])("%i من المؤنث", (count, text) => expect(counted(count, "shipment")).toBe(text));

  test.each([
    [1, "سطر واحد"],
    [2, "سطران"],
    [5, "5 أسطر"],
    [40, "40 سطراً"],
    [200, "200 سطر"],
    [1_211, "1,211 سطراً"],
  ])("%i من المذكر", (count, text) => expect(counted(count, "line")).toBe(text));

  test("بعد حرف الجر", () => expect(`من ${counted(2, "shipment", "object")}`).toBe("من شحنتين"));

  test("بخط كبير", () => {
    expect(countedParts(183, "task")).toEqual(["183", "مهمة"]);
    expect(countedParts(2, "case")).toEqual(["قضيتان", ""]);
  });
});
