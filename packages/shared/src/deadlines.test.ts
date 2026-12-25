import { describe, expect, it } from "vitest";
import { type Allowance, deadline, halved } from "./deadlines.ts";

/** الجمعة عطلة، والدوام من 9 إلى 21. 25 كانون الأول 2026 يوم جمعة */
const office = {
  calendar: { daysOff: [5], holidays: ["2026-12-31"] },
  hours: { opensAt: 9, closesAt: 21 },
};
const baghdad = (text: string) => new Date(`${text}:00+03:00`);
const due = (from: string, allowance: Allowance) =>
  new Date(deadline(baghdad(from), allowance, office).getTime() + 3 * 3_600_000)
    .toISOString()
    .slice(0, 16);

describe("ساعات الدوام", () => {
  const twoHours = { clock: "work", minutes: 120 } as const;
  it("تنتهي في اليوم نفسه إذا اتسع", () => {
    expect(due("2026-12-26T10:00", twoHours)).toBe("2026-12-26T12:00");
  });
  it("تبدأ مع الدوام إذا فُتحت قبله", () => {
    expect(due("2026-12-26T06:00", twoHours)).toBe("2026-12-26T11:00");
  });
  it("تكمل ما بقي منها صباح اليوم التالي", () => {
    expect(due("2026-12-26T20:30", twoHours)).toBe("2026-12-27T10:30");
  });
  it("تتجاوز الجمعة والعطلة", () => {
    expect(due("2026-12-24T21:30", twoHours)).toBe("2026-12-26T11:00");
    expect(due("2026-12-30T20:00", twoHours)).toBe("2027-01-02T10:00");
  });
});

describe("الساعات العادية", () => {
  it("لا يوقفها الليل", () => {
    expect(due("2026-12-26T22:00", { clock: "plain", hours: 24 })).toBe("2026-12-27T22:00");
  });
  it("ما ينتهي في عطلة يمتد إلى ظهر أول يوم عمل", () => {
    expect(due("2026-12-24T15:00", { clock: "plain", hours: 24 })).toBe("2026-12-26T12:00");
  });
  it("الطوارئ لا توقفها عطلة", () => {
    expect(due("2026-12-24T15:00", { clock: "always", hours: 24 })).toBe("2026-12-25T15:00");
  });
});

describe("أيام العمل", () => {
  it("اليوم نفسه حتى نهاية دوامه", () => {
    expect(due("2026-12-26T10:00", { clock: "days", days: 0 })).toBe("2026-12-26T21:00");
  });
  it("ما وصل بعد الدوام يومه الأول هو التالي", () => {
    expect(due("2026-12-26T21:30", { clock: "days", days: 0 })).toBe("2026-12-27T21:00");
    expect(due("2026-12-25T10:00", { clock: "days", days: 1 })).toBe("2026-12-27T21:00");
  });
});

it("كل درجة لها نصف مهلة ما قبلها، ولا تقل عن ربع ساعة", () => {
  expect(halved({ clock: "work", minutes: 120 }, 2)).toEqual({ clock: "work", minutes: 30 });
  expect(halved({ clock: "work", minutes: 15 }, 3)).toEqual({ clock: "work", minutes: 15 });
  expect(halved({ clock: "always", hours: 0.1 }, 1)).toEqual({ clock: "always", hours: 0.1 });
  expect(halved({ clock: "plain", hours: 24 }, 1)).toEqual({ clock: "plain", hours: 12 });
  expect(halved({ clock: "days", days: 3 }, 1)).toEqual({ clock: "days", days: 1 });
});
