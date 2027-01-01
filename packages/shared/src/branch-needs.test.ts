import { expect, test } from "vitest";
import { advice, BRANCH_NEED_CODES, blocking } from "./branch-needs.ts";

test("لا يمنع كلمة «جاهز» إلا ما لا يعمل الفرع بدونه. وما عداه نصيحة", () => {
  expect(blocking(["phone", "emergency"])).toEqual([]);
  expect(blocking(["phone", "areas"])).toEqual(["areas"]);
  // رحلة بلا مسار تُفتح وتصل، وتبقى بلا كلفة
  expect(blocking(BRANCH_NEED_CODES)).toEqual([
    ...["manager", "store", "cashier", "courier"],
    ...["areas", "prices"],
  ]);
  expect(advice(BRANCH_NEED_CODES)).toEqual([
    ...["covered", "commission", "box", "merchants"],
    ...["routes", "phone", "emergency"],
  ]);
});
