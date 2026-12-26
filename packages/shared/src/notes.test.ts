import { expect, test } from "vitest";
import { notesOf, totalOf } from "./notes.ts";

test("مجموع العدّ من فئاته، والفارغ صفر", () => {
  expect(totalOf({ "50000": 72, "25000": 40, "10000": 21, "5000": 4, "1000": 1, "500": 2 })).toBe(
    4_832_000,
  );
  expect(totalOf({})).toBe(0);
});

test("المبلغ بأقل عدد من الأوراق، وما لا تكفيه أصغر فئة مرفوض", () => {
  expect(notesOf(87_750)).toEqual({
    "50000": 1,
    "25000": 1,
    "10000": 1,
    "1000": 2,
    "500": 1,
    "250": 1,
  });
  expect(() => notesOf(100)).toThrow();
});
