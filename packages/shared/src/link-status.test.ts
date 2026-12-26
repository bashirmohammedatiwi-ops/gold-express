import { expect, test } from "vitest";
import { EVERYONE, type LinkCounts, linkStateOf } from "./link-status.ts";

const minute = (over: Partial<LinkCounts>): LinkCounts => ({
  ...{ requests: 100, failed: 0, slow: 0, isLate: false, failedFor: [1, 2], slowFor: [1, 2] },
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
  ["كل الفشل من حساب واحد", { failed: 90, failedFor: [1], slow: 90, slowFor: [1] }, "ok"],
  ["فشل قبل قراءة المفتاح", { failed: 90, failedFor: [EVERYONE] }, "down"],
  ["الأشد يغلب", { isLate: true, failed: 80 }, "down"],
])("%s", (_name, over, state) => {
  expect(linkStateOf(minute(over))).toBe(state);
});
