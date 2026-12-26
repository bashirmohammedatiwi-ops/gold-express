import { describe, expect, test } from "vitest";
import { pickupEnds, pickupTimes, pickupTimeText } from "./handovers.ts";
import { INITIAL_WORK_RULES } from "./work-rules.ts";

const FRIDAY_OFF = { calendar: { daysOff: [5], holidays: ["2026-12-27"] } };
const at = (day: string, time: string) => new Date(`${day}T${time}:00+03:00`);
const texts = (now: Date) =>
  pickupTimes(now, FRIDAY_OFF).map((time) => pickupTimeText(time, now.toISOString().slice(0, 10)));

describe("مواعيد الاستلام", () => {
  test("قبل الظهر يُعرض اليوم أيضاً، وبعده غداً وحده", () => {
    expect(texts(at("2026-12-22", "10:00"))).toEqual([
      "اليوم بعد الظهر",
      "غداً صباحاً",
      "غداً بعد الظهر",
    ]);
    expect(texts(at("2026-12-22", "12:00"))).toEqual(["غداً صباحاً", "غداً بعد الظهر"]);
  });

  test("العطلة لا تُعرض: من الخميس إلى السبت، ومن السبت إلى الاثنين", () => {
    expect(texts(at("2026-12-24", "15:00"))).toEqual(["السبت صباحاً", "السبت بعد الظهر"]);
    expect(texts(at("2026-12-26", "15:00"))).toEqual(["الاثنين صباحاً", "الاثنين بعد الظهر"]);
  });

  test("ينتهي موعد الصباح في الواحدة، وموعد بعد الظهر مع دوام الفرع", () => {
    const hours = { hours: INITIAL_WORK_RULES };
    const day = "2026-12-22";
    expect(pickupEnds({ day, part: "morning" }, hours)).toEqual(at(day, "13:00"));
    expect(pickupEnds({ day, part: "afternoon" }, hours)).toEqual(at(day, "21:00"));
  });
});
