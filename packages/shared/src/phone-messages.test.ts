import { describe, expect, it } from "vitest";
import {
  fieldsFor,
  fillText,
  MESSAGE_FIELDS,
  MESSAGE_MOMENTS,
  MOMENTS,
  type MomentFacts,
  momentOf,
  nextAllowed,
  shopInText,
  smsParts,
  textProblem,
} from "./phone-messages.ts";

const now = new Date("2026-12-29T09:00:00Z");
const shipment: MomentFacts = {
  ...{ status: "new", direction: "forward", returnDecidedAt: null, attemptFailedAt: null },
  ...{ postponedTo: null, currentBranchId: 1, destinationBranchId: 2, splitFromId: null },
};
const step = (before: Partial<MomentFacts> | null, after: Partial<MomentFacts>) =>
  momentOf(before && { ...shipment, ...before }, { ...shipment, ...after });

describe("ما يعني الزبون", () => {
  it("طريقها كله، كل حال مرة", () => {
    expect(step(null, {})).toBe("new");
    expect(step({}, { status: "picked_up" })).toBe("picked_up");
    expect(step({ status: "picked_up" }, { status: "at_warehouse" })).toBeNull();
    expect(step({ status: "at_warehouse" }, { status: "in_transit" })).toBe("in_transit");
    const arrived = { status: "at_warehouse", currentBranchId: 2 } as const;
    expect(step({ status: "in_transit" }, arrived)).toBe("arrived");
    expect(step(arrived, { ...arrived, status: "out_for_delivery" })).toBe("out");
    const out = { ...arrived, status: "out_for_delivery" } as const;
    expect(step(out, out)).toBeNull();
    expect(step(out, { ...out, attemptFailedAt: now })).toBe("failed");
    expect(step(out, { ...out, attemptFailedAt: now, postponedTo: "2027-01-02" })).toBe(
      "postponed",
    );
    expect(step({ ...out, attemptFailedAt: now }, arrived)).toBeNull();
    expect(step(out, { ...out, status: "delivered" })).toBe("delivered");
    expect(step(out, { ...out, status: "partially_delivered" })).toBe("delivered");
  });

  it("ما يحدث بيننا بعد ذلك لا يُكتب عنه", () => {
    const out = { status: "out_for_delivery", currentBranchId: 2 } as const;
    const decided = { ...out, returnDecidedAt: now };
    expect(step(out, decided)).toBe("returned");
    expect(step(out, { ...decided, attemptFailedAt: now })).toBe("returned");
    const back = { ...decided, status: "in_transit", direction: "return" } as const;
    expect(step(decided, back)).toBeNull();
    expect(step(back, { ...back, status: "returned" })).toBeNull();
    // تصحيح تسليم سُجل خطأ
    expect(step({ status: "delivered" }, out)).toBeNull();
    expect(step({ status: "delivered" }, { status: "partially_delivered" })).toBeNull();
    // قطعة رجعت من شحنة سُلّم باقيها
    expect(step(null, { splitFromId: 9, status: "at_warehouse" })).toBeNull();
  });
});

describe("النص", () => {
  it("نصوصنا الأولية سليمة، ولا حقل فيها غير المسموح", () => {
    for (const moment of MESSAGE_MOMENTS) {
      expect(textProblem(moment, MOMENTS[moment].initial)).toBeNull();
      expect(smsParts(fillText(MOMENTS[moment].initial, MESSAGE_FIELDS))).toBeLessThanOrEqual(3);
    }
    expect(fieldsFor("out")).not.toContain("الموعد");
    expect(fieldsFor("postponed")).toContain("الموعد");
  });

  it("لا مبلغ ولا عنوان ولا هاتف ولا رابط مكتوب", () => {
    for (const wrong of ["{المبلغ}", "{العنوان}", "{الهاتف}", "{ المتجر}", "{", "{}"]) {
      expect(textProblem("out", `نص ${wrong}`)).not.toBeNull();
    }
    for (const wrong of ["https://x", "www.x", "ادخل example.com الآن"]) {
      expect(textProblem("out", wrong)).toContain("رابط");
    }
  });

  it("اسم المتجر كلمات قصيرة", () => {
    expect(shopInText("أزياء نور (الكرادة)")).toBe("أزياء نور الكرادة");
    expect(shopInText("bit.ly/x\n{رقم}")).toBe("bit ly x رقم");
    expect(shopInText("🎁🎁")).toBe("المتجر");
    expect(shopInText("م".repeat(80))).toHaveLength(30);
  });

  it("العربي 70 حرفاً في الجزء، وبعدها 67", () => {
    expect(
      ["م".repeat(70), "م".repeat(71), "م".repeat(134), "م".repeat(135)].map(smsParts),
    ).toEqual([1, 2, 2, 3]);
    expect(["a".repeat(160), "a".repeat(161)].map(smsParts)).toEqual([1, 2]);
  });
});

it("لا يرن هاتف خارج ساعات الإرسال", () => {
  const at = (text: string) =>
    nextAllowed(new Date(`${text}:00+03:00`), { from: 9, until: 21 }).toISOString();
  expect(at("2026-12-29T09:00")).toBe("2026-12-29T06:00:00.000Z");
  expect(at("2026-12-29T20:59")).toBe("2026-12-29T17:59:00.000Z");
  expect(at("2026-12-29T21:00")).toBe("2026-12-30T06:00:00.000Z");
  expect(at("2026-12-30T00:30")).toBe("2026-12-30T06:00:00.000Z");
});
