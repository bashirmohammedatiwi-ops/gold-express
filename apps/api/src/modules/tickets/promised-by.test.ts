import { expect, test } from "vitest";
import { promisedBy } from "./promised-by.ts";

const now = new Date("2026-12-27T09:00:00Z");
const past = new Date("2026-12-24T09:00:00Z");
const next = new Date("2026-12-28T09:00:00Z");
const NOTHING = { replyBy: null, isLate: false };
const LATE = { replyBy: null, isLate: true };

const inCase = (stage: "investigating" | "deciding" | "waiting" | "decided", dueAt: Date) =>
  promisedBy({ status: "in_case", dueAt: past }, { stage, dueAt }, now);

test("قضية عندنا: موعدها إن لم يفت، وإلا قلنا إننا تأخرنا", () => {
  expect(inCase("investigating", next)).toEqual({ replyBy: next.toISOString(), isLate: false });
  expect(inCase("deciding", past)).toEqual(LATE);
});

test("قضية تنتظر غيرنا أو حُسمت: لا موعد ولا تأخير", () => {
  for (const stage of ["waiting", "decided"] as const) {
    expect(inCase(stage, past)).toEqual(NOTHING);
    expect(inCase(stage, next)).toEqual(NOTHING);
  }
});

test("تذكرة مفتوحة فات موعدها لا تعد بيوم مضى، والمنتظرة والمنتهية بلا موعد", () => {
  expect(promisedBy({ status: "open", dueAt: past }, null, now)).toEqual(LATE);
  expect(promisedBy({ status: "waiting", dueAt: past }, null, now)).toEqual(NOTHING);
  expect(promisedBy({ status: "closed", dueAt: past }, null, now)).toEqual(NOTHING);
});
