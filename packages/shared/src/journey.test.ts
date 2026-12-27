import { expect, test } from "vitest";
import { type TrackPlace, trackSteps } from "./index.ts";

const ON_ROAD: TrackPlace = {
  ...{ status: "in_transit", direction: "forward", returnDecided: false },
  ...{ isUnmoved: false, isMissing: false, crossesBranches: true, hasArrived: false },
};
const nowAt = (over: Partial<TrackPlace>) =>
  trackSteps({ ...ON_ROAD, ...over })?.find(({ state }) => state === "now")?.label;

test("خط الزبون يقف حيث وصلت", () => {
  expect(nowAt({ status: "new" })).toBe("الاستلام");
  expect(nowAt({ status: "at_warehouse" })).toBe("المخزن");
  expect(nowAt({ status: "at_warehouse", hasArrived: true })).toBe("بين الفروع");
  expect(nowAt({ status: "out_for_delivery" })).toBe("التوصيل");
  expect(nowAt({ status: "partially_delivered" })).toBe("التسليم");
});

test("شحنة لا تغادر فرعها بلا خطوة نقل", () => {
  const steps = trackSteps({ ...ON_ROAD, status: "at_warehouse", crossesBranches: false });
  expect(steps?.map(({ label }) => label)).toEqual(["الاستلام", "المخزن", "التوصيل", "التسليم"]);
});

test("ما توقف أو رجع بلا خط", () => {
  expect(trackSteps({ ...ON_ROAD, returnDecided: true })).toBeNull();
  expect(trackSteps({ ...ON_ROAD, isMissing: true })).toBeNull();
  expect(trackSteps({ ...ON_ROAD, status: "cancelled" })).toBeNull();
});
