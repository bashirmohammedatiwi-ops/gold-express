import { describe, expect, test } from "vitest";
import { bestCarrier, carrierExposure, carrierNet } from "./carriers.ts";

const offer = (carrierId: number, fee: number, delivered = 0, finished = 0) => ({
  ...{ carrierId, fee, delivered, finished },
});

describe("من تأخذ شحنات المحافظة", () => {
  test("الأرخص، وعند التساوي الأقدم", () => {
    expect(bestCarrier([])).toBeNull();
    expect(bestCarrier([offer(3, 5000), offer(2, 4000), offer(1, 4000)])).toBe(1);
  });
  test("الأنجح يغلب السعر إذا بان الفرق بعد عدد يكفي", () => {
    const cheap = offer(1, 4000, 70, 100);
    expect(bestCarrier([cheap, offer(2, 5000, 90, 100)])).toBe(2);
    expect(bestCarrier([cheap, offer(2, 5000, 73, 100)])).toBe(1);
    expect(bestCarrier([cheap, offer(2, 5000, 20, 20)])).toBe(1);
  });
});

test("الصافي كما في مثال الاتفاق", () => {
  expect(carrierNet({ theyOwe: 1_000_000 - 100_000, weOwe: 600_000 - 60_000 })).toBe(360_000);
});
test("ما علينا لها لا يوسع حد دينها", () => {
  expect(carrierExposure(-50_000, 200_000)).toBe(200_000);
  expect(carrierExposure(900_000, 200_000)).toBe(1_100_000);
});
