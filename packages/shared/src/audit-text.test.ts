import { expect, test } from "vitest";
import { AUDIT_ACTION_CODES, AUDIT_GROUPS, actionsOf } from "./audit-actions.ts";
import { AUDIT_FIELD_NAMES, auditKeysOf } from "./audit-fields.ts";
import { auditChanges, changeInWords } from "./audit-text.ts";

const words = (before: Record<string, unknown> | null, after: Record<string, unknown> | null) =>
  auditChanges({ before, after }).map((change) => `${change.label}: ${changeInWords(change)}`);

test("كل سطر يقول من ماذا إلى ماذا", () => {
  expect(words({ fee: 5000 }, { fee: 4000 })).toEqual(["الأجرة: من 5,000 إلى 4,000"]);
  expect(words({ phone: null }, { phone: "0770" })).toEqual(["الهاتف: لم يكن مكتوباً، وصار 0770"]);
  expect(words({ note: "قديمة" }, { note: null })).toEqual(["ملاحظة: كان قديمة، ومُسح"]);
  expect(words({ isActive: true }, { isActive: false })).toEqual(["الحالة: من يعمل إلى لا يعمل"]);
});

test("ما أُضيف يُكتب كما هو بلا الفارغ، وما حُذف يُكتب ما كان", () => {
  expect(words(null, { fee: 5000, phone: null })).toEqual(["الأجرة: 5,000"]);
  expect(words({ rate: "10%", endsOn: null }, null)).toEqual(["الرسم: 10%"]);
});

test("الرموز تُكتب كلاماً، والشيء داخل السطر بما نعرف اسمه منه", () => {
  expect(words(null, { category: "fuel", step: "close", outcome: "solved" })).toEqual([
    "البند: وقود",
    "ما فعله: أغلقها",
    "كيف انتهت: حُلّت",
  ]);
  expect(words(null, { quotes: [10_000, 12_000] })).toEqual(["أسعار السوق (د.ع): 10,000، 12,000"]);
  expect(words(null, { shipment: { pieces: 2, areaId: 7 }, boxOwnerId: "01a" })).toEqual([
    "الشحنة: عدد القطع: 2",
  ]);
  expect(words(null, { payout: 12345 })).toEqual(["رقم الدفعة: 12345"]);
});

test("الاسم الواحد يجد كل الحقول التي تُكتب به", () => {
  expect(auditKeysOf("الاسم")).toEqual(["الاسم", "name", "fullName", "label"]);
  expect(new Set(AUDIT_FIELD_NAMES).size).toBe(AUDIT_FIELD_NAMES.length);
});

test("كل فعل في نوع يُفلتر به", () => {
  expect(AUDIT_GROUPS.flatMap(actionsOf).toSorted()).toEqual([...AUDIT_ACTION_CODES].toSorted());
});
