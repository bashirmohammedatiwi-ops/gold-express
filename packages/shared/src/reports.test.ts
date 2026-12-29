import { expect, test } from "vitest";
import { periodSaid } from "./reports.ts";

test("الأيام بشهرها وسنتها مرة واحدة إذا لم يختلفا", () => {
  expect(periodSaid("2026-12-05", "2026-12-05")).toBe("يوم 5 كانون الأول 2026");
  expect(periodSaid("2026-12-23", "2026-12-29")).toBe("من 23 إلى 29 كانون الأول 2026");
  expect(periodSaid("2026-11-30", "2026-12-29")).toBe("من 30 تشرين الثاني إلى 29 كانون الأول 2026");
  expect(periodSaid("2026-12-29", "2027-01-04")).toBe(
    "من 29 كانون الأول 2026 إلى 4 كانون الثاني 2027",
  );
});
