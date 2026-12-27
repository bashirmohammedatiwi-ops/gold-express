import { describe, expect, it } from "vitest";
import { type GoodsProposal, goodsPeople, shareOfSale } from "./company-goods.ts";
import { differenceReturnedLines, goodsSaleLines, isBalanced } from "./money.ts";

describe("ثمن بضاعة بيعت", () => {
  it.each([
    ["كله علينا", { cost: 45_000, employee: 0, carrier: 0 }, 20_000, 0, 0],
    ["تحمله موظف كله", { cost: 45_000, employee: 45_000, carrier: 0 }, 20_000, 20_000, 0],
    ["دفعت شركة جزءاً", { cost: 45_000, employee: 0, carrier: 30_000 }, 20_000, 0, 5000],
    ["تحمله الاثنان", { cost: 45_000, employee: 10_000, carrier: 30_000 }, 25_000, 5000, 15_000],
    ["لم يغط كلفتنا", { cost: 45_000, employee: 10_000, carrier: 0 }, 35_000, 0, 0],
    ["بيعت بأكثر منها", { cost: 45_000, employee: 10_000, carrier: 5000 }, 90_000, 10_000, 5000],
  ])("%s", (_, bearers, price, employee, carrier) => {
    expect(shareOfSale(bearers, price)).toEqual({ employee, carrier });
  });
  it("لا يضيع دينار عند القسمة", () => {
    const { employee, carrier } = shareOfSale(
      { cost: 10_000, employee: 3333, carrier: 6667 },
      1001,
    );
    expect(employee + carrier).toBe(1001);
  });
});

describe("كم شخصاً يقرر", () => {
  const sale: GoodsProposal = {
    ...{ action: "sell", isPerishable: false, isIntact: true },
    ...{ quotes: [30_000, 40_000, 50_000], price: 20_000 },
  };
  it.each([
    ["حتى الحد", sale, 500_000, 1],
    ["فوق الحد", sale, 500_001, 2],
    ["بأقل من نصف السعر", { ...sale, price: 19_999 }, 45_000, 2],
    ["تفسد", { ...sale, isPerishable: true }, 45_000, 2],
    ["إتلاف تالفة", { ...sale, action: "destroy", isIntact: false, price: null }, 45_000, 1],
    ["إتلاف سليمة", { ...sale, action: "destroy", price: null }, 45_000, 2],
  ] as const)("%s", (_, proposal, cost, people) => {
    expect(goodsPeople(proposal, cost)).toBe(people);
  });
});

it("ت11 وت6 ب متوازنة، نقداً ومن الرصيد", () => {
  const box = { branchId: 1, userId: "u" };
  expect(isBalanced(goodsSaleLines(box, 2, 20_000))).toBe(true);
  expect(isBalanced(differenceReturnedLines({ box }, 2, 20_000))).toBe(true);
  expect(isBalanced(differenceReturnedLines({ merchantId: 3 }, 2, 20_000))).toBe(true);
});
