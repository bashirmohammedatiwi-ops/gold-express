import { describe, expect, test } from "vitest";
import {
  CHANGE_KINDS,
  type ChangeFacts,
  type ChangeKind,
  changePlace,
  changeVerdict,
  troublesAt,
} from "./changes.ts";

const stored: ChangeFacts = {
  status: "at_warehouse",
  direction: "forward",
  returnDecided: false,
  hasOpenCase: false,
  wentOut: false,
  codAmount: 50_000,
  value: 50_000,
  dateUntil: "2026-12-30",
  isCustomersDate: false,
  visitsOver: false,
  changesToday: 0,
};
const allow = (kind: ChangeKind, over: Partial<ChangeFacts> = {}) =>
  changeVerdict(kind, { ...stored, ...over }).allow;

describe("ما يُنفذ فوراً وما يحتاج موظفاً", () => {
  test("تغيير عادي على شحنة في المخزن يُنفذ فوراً، والإلغاء بعد استلامها قرار", () => {
    for (const kind of ["date", "address", "phone", "phone2", "note"] as const) {
      expect(allow(kind)).toBe("direct");
    }
    expect(allow("cancel")).toBe("decision");
    expect(allow("cancel", { status: "new" })).toBe("direct");
    expect(allow("cancel", { status: "in_transit" })).toBe("no");
  });
  test("لا يتغير شيء بعد نهايتها، أو تأكيد راجعها، أو وعليها قضية", () => {
    for (const kind of CHANGE_KINDS) {
      expect(allow(kind, { status: "delivered" })).toBe("no");
      expect(allow(kind, { returnDecided: true })).toBe("no");
      expect(allow(kind, { direction: "return" })).toBe("no");
      expect(allow(kind, { hasOpenCase: true })).toBe("no");
    }
  });
  test("موعد قاله الزبون، وزيارة فوق العدد، وأيام انتهت", () => {
    expect(allow("date", { isCustomersDate: true })).toBe("decision");
    expect(allow("date", { visitsOver: true })).toBe("decision");
    expect(allow("date", { dateUntil: null })).toBe("no");
  });
  test("المدفوعة وما فوق المليون لا يتغير عنوانها أو هاتفها بكلمة", () => {
    for (const kind of ["address", "phone", "phone2"] as const) {
      expect(allow(kind, { codAmount: 0 })).toBe("decision");
      expect(allow(kind, { value: 1_000_001 })).toBe("decision");
      expect(allow(kind, { value: 1_000_000 })).toBe("direct");
    }
    expect(allow("note", { codAmount: 0 })).toBe("direct");
  });
  test("تبديل الرقم بعد خروجها قرار، وإضافة رقم ثانٍ لا", () => {
    expect(allow("phone", { wentOut: true })).toBe("decision");
    expect(allow("phone2", { wentOut: true })).toBe("direct");
  });
  test("التغيير الثالث في اليوم يقرره موظف", () => {
    expect(allow("address", { changesToday: 1 })).toBe("direct");
    expect(allow("address", { changesToday: 2 })).toBe("decision");
  });
});

test("مكان الشحنة يحدد من يؤكد، وأسباب التعذر التي تخصه", () => {
  expect(changePlace({ status: "in_transit", holderType: "courier" })).toBe("road");
  expect(changePlace({ status: "out_for_delivery", holderType: "courier" })).toBe("courier");
  expect(changePlace({ status: "at_warehouse", holderType: "branch" })).toBe("store");
  expect(changePlace({ status: "new", holderType: "merchant" })).toBe("merchant");
  expect(troublesAt("courier")).toEqual(["at_customer", "off_route", "incomplete"]);
  expect(troublesAt("road")).toEqual([]);
});
