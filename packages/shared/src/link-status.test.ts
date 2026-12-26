import { expect, test } from "vitest";
import { type LinkCounts, linkStateOf } from "./link-status.ts";

const minute = (over: Partial<LinkCounts>): LinkCounts => ({
  ...{ requests: 100, failed: 0, slow: 0, isLate: false },
  ...over,
});

test.each([
  ["هادئة", { requests: 0 }, "ok"],
  ["طلبان فشلا في ليلة هادئة", { requests: 2, failed: 2 }, "ok"],
  ["قليل من كثير", { requests: 1000, failed: 20 }, "ok"],
  ["خمسة من مئة", { failed: 5 }, "errors"],
  ["نصفها", { failed: 50 }, "down"],
  ["ربعها بطيء", { slow: 25 }, "slow"],
  ["الإشعارات لا تخرج", { isLate: true, slow: 60 }, "late"],
  ["الأشد يغلب", { isLate: true, failed: 80 }, "down"],
])("%s", (_name, over, state) => {
  expect(linkStateOf(minute(over))).toBe(state);
});
