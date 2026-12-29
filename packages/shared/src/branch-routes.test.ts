import { describe, expect, it } from "vitest";
import { nextArrival, routeCostOf } from "./branch-routes.ts";

describe("المسار بين فرعين", () => {
  it("الكلفة: الثابت، ثم كل شحنة حسب منطقتها", () => {
    const route = { costTrip: 10_000, costCenter: 500, costOutskirts: 750 };
    expect(routeCostOf(route, { center: 0, outskirts: 0 })).toBe(10_000);
    expect(routeCostOf(route, { center: 10, outskirts: 4 })).toBe(18_000);
  });

  it("الموعد القادم: اليوم إن لم يفت، وإلا في أول يوم يخرج فيه", () => {
    // الثلاثاء 29 كانون الأول 2026، العاشرة صباحاً في بغداد
    const now = new Date("2026-12-29T07:00:00Z");
    expect(nextArrival({ days: [], leavesAt: "14:00", hours: 5 }, now)).toBe("2026-12-29T19:00");
    expect(nextArrival({ days: [], leavesAt: "08:00", hours: 5 }, now)).toBe("2026-12-30T13:00");
    expect(nextArrival({ days: [6], leavesAt: "14:00", hours: 12 }, now)).toBe("2027-01-03T02:00");
    expect(nextArrival({ days: [], leavesAt: null, hours: 3 }, now)).toBe("2026-12-29T13:00");
    expect(nextArrival({ days: [], leavesAt: "14:00", hours: null }, now)).toBe("");
  });
});
