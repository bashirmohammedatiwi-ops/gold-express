import { describe, expect, test } from "vitest";
import { isReadable, meaningOfWord, readStatement, statementTable } from "./carrier-statement.ts";
import {
  differencesIn,
  missingHereReason,
  missingThereReason,
  type OurSide,
} from "./reconciliation.ts";

const OURS: OurSide = {
  ...{ state: "delivered", cash: 45_000, expects: 45_000, fee: 4000, endedLater: false },
  ...{ isSettled: false, isOnHold: false, isDecided: false, hasPart: false, isCorrected: false },
  ...{ isByStaff: false, amountChanged: false, newsRefused: false, saidReturned: false },
  prices: [4000, 6000],
};
const OPEN: OurSide = { ...OURS, state: "open", cash: 0 };
const said = (over: Partial<Parameters<typeof differencesIn>[1]> = {}) => ({
  ...{ state: "delivered" as const, cash: 45_000, fee: 4000 },
  ...over,
});

describe("كشف الشركة", () => {
  test("أعمدتها بأسمائها، واسم الشركة فوقها، والمجموع تحتها", () => {
    const table = statementTable(
      [
        ["شركة الطريق", ""],
        ["ت", "رقم الوصل", "حالة الطلب", "المبلغ (د.ع)", "أجور التوصيل", "التاريخ"],
        ["1", "10000012", "واصل", "45,000", "4000 د.ع", "9/3/2026"],
        ["2", "10000013", "راجع", "", "٠", "2026-03-10"],
        ["", "", "المجموع", "45,000", "4000", ""],
      ],
      {},
    );
    expect(isReadable(table.columns)).toBe(true);
    expect(readStatement(table)).toEqual({
      problems: [],
      lines: [
        {
          ...{ line: 3, number: "10000012", theirNumber: null, state: "واصل" },
          ...{ cash: 45_000, fee: 4000, day: "2026-03-09" },
        },
        {
          ...{ line: 4, number: "10000013", theirNumber: null, state: "راجع" },
          ...{ cash: null, fee: 0, day: "2026-03-10" },
        },
      ],
    });
  });

  test("ما اختاره أحد سابقاً يغلب الاسم الشائع، ولا يبقى العمود لحقلين", () => {
    const lines = [
      ["المبلغ", "الصافي بيد المندوب", "الباركود"],
      ["1", "2", "3"],
    ];
    expect(statementTable(lines, {}).columns).toEqual({ cash: 0, number: 2 });
    expect(statementTable(lines, { cash: "الصافي بيد المندوب", fee: "المبلغ" }).columns).toEqual({
      ...{ cash: 1, number: 2, fee: 0 },
    });
    expect(isReadable({ number: 2 })).toBe(false);
  });

  test("مبلغ لا يُفهم يُقال أين هو، وعمود كله بالآلاف يصير بالدينار", () => {
    const read = (cash: string[]) =>
      readStatement({
        columns: { number: 0, cash: 1 },
        rows: cash.map((cell, i) => ({ line: i + 2, cells: [`N${i}`, cell] })),
      });
    expect(read(["45000", "45 أو 50"]).problems).toEqual([
      "السطر 3: لم نفهم المبلغ المقبوض «45 أو 50»",
    ]);
    expect(read(["25", "17.5", "0"]).lines.map(({ cash }) => cash)).toEqual([25_000, 17_500, 0]);
    expect(read(["25", "17500"]).lines.map(({ cash }) => cash)).toEqual([25, 17_500]);
  });

  test("كلمات الحالة الشائعة", () => {
    const meanings = ["تم التسليم", "واصل جزئي", "راجع", "لم يسلم", "قيد التوصيل", "مؤجل", "xyz"];
    expect(meanings.map(meaningOfWord)).toEqual([
      ...["delivered", "partial", "returned", "failed", "out", "postponed", null],
    ]);
  });
});

describe("سبب الفرق", () => {
  test("المتطابقة لا فرق فيها، وما لم تقله لا يُعد فرقاً", () => {
    expect(differencesIn(OURS, said())).toEqual([]);
    expect(differencesIn(OURS, { state: null, cash: 45_000, fee: null })).toEqual([]);
    expect(differencesIn(OURS, { state: "delivered", cash: null, fee: null })).toEqual([]);
    // كشفها كُتب قبل أن تنتهي
    expect(
      differencesIn({ ...OURS, endedLater: true }, said({ state: "open", cash: 1, fee: 1 })),
    ).toEqual([]);
  });

  test("الحالة", () => {
    const reason = (ours: OurSide, state: "delivered" | "returned" | "open" | "unknown") =>
      differencesIn(ours, said({ state }))[0]?.reason;
    expect(reason(OPEN, "delivered")).toBe("not_heard");
    expect(reason({ ...OPEN, newsRefused: true }, "delivered")).toBe("refused_news");
    expect(reason({ ...OPEN, saidReturned: true }, "returned")).toBe("not_scanned");
    expect(reason({ ...OPEN, isCorrected: true }, "delivered")).toBe("corrected");
    expect(reason(OURS, "open")).toBe("behind");
    expect(reason(OURS, "returned")).toBe("each_side");
    expect(reason({ ...OURS, isByStaff: true }, "returned")).toBe("by_staff");
    expect(reason(OURS, "unknown")).toBe("unknown_word");
    // كشف بلا حالات هو كشف ما سلّمته
    expect(differencesIn(OPEN, { state: null, cash: 45_000, fee: null })[0]?.reason).toBe(
      "not_heard",
    );
  });

  test("المبلغ والأجرة، والاثنان معاً", () => {
    expect(differencesIn(OURS, said({ cash: 40_000, fee: 6000 }))).toEqual([
      { field: "amount", reason: "other_amount" },
      { field: "fee", reason: "other_zone" },
    ]);
    const amount = (over: Partial<OurSide>) =>
      differencesIn({ ...OURS, ...over }, said({ cash: 1 }))[0]?.reason;
    expect(amount({ isOnHold: true })).toBe("on_hold");
    expect(amount({ isDecided: true })).toBe("decided");
    expect(amount({ hasPart: true })).toBe("part");
    expect(amount({ amountChanged: true })).toBe("amount_changed");
    const fee = (ours: number, theirs: number) =>
      differencesIn({ ...OURS, fee: ours }, said({ fee: theirs }))[0]?.reason;
    expect(fee(3000, 4000)).toBe("price_changed");
    expect(fee(4000, 9000)).toBe("other_fee");
  });

  test("ما ينقص عند أحدنا", () => {
    expect(missingThereReason({ ...OPEN }, true)).toBe("still_there");
    expect(missingThereReason({ ...OURS, isSettled: true }, true)).toBe("settled");
    expect(missingThereReason(OURS, true)).toBe("edge_day");
    expect(missingThereReason(OURS, false)).toBe("not_listed");
    const found = { isTheirs: false, here: null, isWithOther: false };
    expect(missingHereReason(null)).toBe("unknown_number");
    expect(missingHereReason(found)).toBe("not_given");
    expect(missingHereReason({ ...found, isWithOther: true })).toBe("other_carrier");
    expect(missingHereReason({ ...found, here: "listed" })).toBe("not_given_yet");
    expect(missingHereReason({ ...found, isTheirs: true })).toBe("sent_to_us");
  });
});
