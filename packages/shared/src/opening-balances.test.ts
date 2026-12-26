import { expect, test } from "vitest";
import {
  isLateCorrection,
  isWithin,
  needsGeneralManager,
  objectionDifference,
  objectionProblem,
  objectUntil,
} from "./opening-balances.ts";

const day = (n: number) => new Date(Date.UTC(2027, 0, 1 + n));

test("ن4: يقول 920,000 وفي كشفه 850,000، فالخلاف 70,000 وحده", () => {
  expect(objectionDifference(850_000, 920_000)).toBe(70_000);
  expect(objectionDifference(null, 45_000)).toBe(45_000);
  expect(objectionDifference(-40_000, 0)).toBe(40_000);
  expect(objectionDifference(700_000, 650_000)).toBe(-50_000);
});

test("اعتراض لا معنى له يُقال سببه", () => {
  expect(objectionProblem(45_000, 45_000)).toMatch(/المكتوب/);
  expect(objectionProblem(-40_000, 10_000)).toMatch(/صفراً/);
  expect(objectionProblem(45_000, -1)).toMatch(/صفراً/);
  expect(objectionProblem(null, 0)).toMatch(/اكتب/);
  expect(objectionProblem(-40_000, -10_000)).toBeNull();
  expect(objectionProblem(45_000, 0)).toBeNull();
});

test("يُقبل من الاعتراض بعضه أو كله، ولا يزيد عنه", () => {
  expect([0, 50_000, 70_000].every((part) => isWithin(part, 70_000))).toBe(true);
  expect(isWithin(70_001, 70_000)).toBe(false);
  expect(isWithin(-1, 70_000)).toBe(false);
  expect(isWithin(-50_000, -50_000)).toBe(true);
  expect(isWithin(1, -50_000)).toBe(false);
});

test("المواعيد: ثلاثون يوماً للاعتراض، وبعد ستين يقرر المدير العام", () => {
  expect(objectUntil(day(0))).toEqual(day(30));
  expect(isLateCorrection(day(0), day(60))).toBe(false);
  expect(isLateCorrection(day(0), day(61))).toBe(true);
  expect(needsGeneralManager(100_000)).toBe(false);
  expect(needsGeneralManager(100_001)).toBe(true);
});
