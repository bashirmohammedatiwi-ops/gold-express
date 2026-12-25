import { expect, test } from "vitest";
import { dueWorkDay, nextWorkDay, workDayNumber } from "./index.ts";

/** الجمعة 25 كانون الأول 2026 */
const FRIDAY = "2026-12-25";
const open = { daysOff: [], holidays: [] };
const fridays = { daysOff: [5], holidays: ["2026-12-27"] };

test("يوم الخروج هو الأول، والعطل لا تُحسب", () => {
  expect(workDayNumber(FRIDAY, FRIDAY, open)).toBe(1);
  expect(workDayNumber(FRIDAY, "2026-12-28", open)).toBe(4);
  expect(workDayNumber("2026-12-24", "2026-12-28", fridays)).toBe(3);
});

test("الموعد في عطلة ينتقل إلى أول يوم عمل", () => {
  expect(nextWorkDay("2026-12-26", fridays)).toBe("2026-12-28");
  expect(dueWorkDay("2027-01-01", fridays)).toBe("2027-01-02");
  expect(dueWorkDay("2026-12-26", fridays)).toBe("2026-12-26");
});

test("تقويم كل أيامه عطل لا يعلق", () => {
  expect(nextWorkDay(FRIDAY, { daysOff: [0, 1, 2, 3, 4, 5, 6], holidays: [] })).toBeTruthy();
});
