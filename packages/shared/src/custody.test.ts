/** جدول «ما يبقى مع المندوب بعد الإقفال»، حالة بعد حالة */
import { describe, expect, test } from "vitest";
import {
  type CourierPresence,
  type HeldShipment,
  INITIAL_WORK_RULES,
  isDueToday,
  mustReturn,
  overKeepLimit,
  type ReturnReason,
  type Workplace,
} from "./index.ts";

/** الثلاثاء */
const TODAY = "2026-12-22";
const place = (over: Partial<Workplace> = {}): Workplace => ({
  rules: INITIAL_WORK_RULES,
  calendar: { daysOff: [], holidays: [] },
  today: TODAY,
  ...over,
});
const works: CourierPresence = { isActive: true, leaves: [] };
const parcel = (over: Partial<HeldShipment> = {}): HeldShipment => ({
  codAmount: 50_000,
  declaredValue: null,
  wholeAmount: null,
  direction: "forward",
  returnDecided: false,
  failureReason: "no_answer",
  attempts: 1,
  hasFailed: true,
  postponedTo: null,
  outOn: TODAY,
  extended: false,
  ...over,
});

describe("بعد الإقفال", () => {
  const cases: [string, Partial<HeldShipment>, ReturnReason | null][] = [
    ["لا يرد في الزيارة الأولى: تبقى", {}, null],
    ["لم يصل إليها: تبقى", { failureReason: null, hasFailed: false }, null],
    ["تأكد راجعها", { returnDecided: true }, "return_decided"],
    ["أوقفها التاجر", { failureReason: "stopped_by_merchant" }, "return_decided"],
    ["تالفة", { failureReason: "damaged_or_missing" }, "needs_case"],
    ["محتواها خطأ", { failureReason: "wrong_content" }, "needs_case"],
    ["فشلت زيارتها الثالثة", { attempts: 3 }, "visits_used"],
    [
      "أجّلها الزبون في الثالثة: موعد لا فشل",
      { attempts: 3, failureReason: null, postponedTo: "2026-12-23" },
      null,
    ],
    ["قيمتها مليون بالضبط: تبقى", { codAmount: 1_000_000 }, null],
    ["قيمتها المعلنة فوق المليون", { declaredValue: 1_000_001 }, "high_value"],
    ["يومها الثالث: تبقى", { outOn: "2026-12-20" }, null],
    ["يومها الرابع: تعود", { outOn: "2026-12-19" }, "time_over"],
    ["يومها الرابع مع تمديد: تبقى", { outOn: "2026-12-19", extended: true }, null],
    ["يومها الخامس مع تمديد: تعود", { outOn: "2026-12-18", extended: true }, "time_over"],
    ["موعدها في يومها الرابع: تبقى", { postponedTo: "2026-12-25" }, null],
    ["موعدها بعده: تعود", { postponedTo: "2026-12-26" }, "postponed_too_far"],
  ];
  test.each(cases)("%s", (_, over, expected) => {
    expect(mustReturn(parcel(over), works, place())).toBe(expected);
  });

  test("مندوب موقوف أو مجاز غداً تعود كل شحناته", () => {
    expect(mustReturn(parcel(), { isActive: false, leaves: [] }, place())).toBe("courier_leaves");
    const leave = (from: string, to: string) =>
      mustReturn(parcel(), { isActive: true, leaves: [{ from, to }] }, place());
    expect(leave("2026-12-23", "2026-12-25")).toBe("courier_leaves");
    expect(leave("2026-12-24", "2026-12-25")).toBeNull();
  });

  test("عطلة يوم لا تعيدها، وعطلة يومين تعيدها، ولا يُحسب أي منهما من مدتها", () => {
    const off = (...holidays: string[]) => place({ calendar: { daysOff: [], holidays } });
    expect(mustReturn(parcel(), works, off("2026-12-23"))).toBeNull();
    expect(mustReturn(parcel(), works, off("2026-12-23", "2026-12-24"))).toBe("long_holiday");
    expect(mustReturn(parcel({ outOn: "2026-12-19" }), works, off("2026-12-20"))).toBeNull();
  });

  test("العدد والقيمة: ما زاد يعود", () => {
    expect(overKeepLimit({ count: 14, total: 0 }, 1, INITIAL_WORK_RULES)).toBeNull();
    expect(overKeepLimit({ count: 15, total: 0 }, 1, INITIAL_WORK_RULES)).toMatch(/الحد/);
    expect(overKeepLimit({ count: 3, total: 2_900_000 }, 100_000, INITIAL_WORK_RULES)).toBeNull();
    expect(overKeepLimit({ count: 3, total: 2_900_000 }, 100_001, INITIAL_WORK_RULES)).toMatch(
      /قيمة/,
    );
  });
});

test("المؤجل يدخل القائمة في يوم موعده، والموعد في عطلة ينتقل", () => {
  const due = (postponedTo: string | null, over: Partial<Workplace> = {}) =>
    isDueToday(parcel({ failureReason: null, postponedTo }), place(over));
  expect(due(null)).toBe(true);
  expect(due("2026-12-22")).toBe(true);
  expect(due("2026-12-23")).toBe(false);
  const closedYesterday = { calendar: { daysOff: [], holidays: ["2026-12-21"] } };
  expect(due("2026-12-21", closedYesterday)).toBe(true);
  expect(isDueToday(parcel({ attempts: 3 }), place())).toBe(false);
});
