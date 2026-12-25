import { describe, expect, test } from "vitest";
import {
  type AccountKind,
  cancelledDeliveryLines,
  closingEntries,
  commissionNow,
  type Delivery,
  deliveryLines,
  isBalanced,
  type Line,
  reversed,
  totalOf,
} from "./money.ts";

const COURIER = "ali";
const BOX = { branchId: 1, userId: "rana" };
const delivery: Delivery = {
  merchantId: 7,
  branchId: 1,
  courierId: COURIER,
  cash: 50_000,
  fee: 5000,
  commission: 2000,
};

/** رصيد كل حساب بعد هذه القيود، بلا الأصفار */
function balances(entries: Line[][]): Partial<Record<AccountKind, number>> {
  const sums = new Map<AccountKind, number>();
  for (const lines of entries) {
    expect(isBalanced(lines)).toBe(true);
    for (const { account, change } of lines) sums.set(account, (sums.get(account) ?? 0) + change);
  }
  return Object.fromEntries([...sums].filter(([, sum]) => sum !== 0));
}
const close = (counted: number, owed = 50_000, commission = 2000) =>
  closingEntries({ courierId: COURIER, branchId: 1, box: BOX, owed, commission, counted }).map(
    ({ lines }) => lines,
  );

describe("شحنة 50,000 وأجرتها 5,000 وعمولتها 2,000", () => {
  test("عند التسليم: 50,000 بذمة المندوب، و45,000 للتاجر، و5,000 إيراد", () => {
    expect(balances([deliveryLines(delivery)])).toEqual({
      courier_cash: 50_000,
      merchant_due: 45_000,
      fee_revenue: 5000,
      commission_expense: 2000,
      courier_commission: 2000,
    });
  });

  test("بعد إقفاله بـ 48,000 لا يبقى بذمته شيء، وعمولته أخذها من نقده", () => {
    expect(balances([deliveryLines(delivery), ...close(48_000)])).toEqual({
      cash_box: 48_000,
      merchant_due: 45_000,
      fee_revenue: 5000,
      commission_expense: 2000,
    });
  });

  test("سلّم 38,000 فقط: نقص 10,000 باسمه، وحق التاجر كما هو", () => {
    expect(balances([deliveryLines(delivery), ...close(38_000)])).toMatchObject({
      cash_box: 38_000,
      difference: 10_000,
      merchant_due: 45_000,
    });
  });

  test("سلّم 49,000: الزيادة أمانة، وليست إيراداً", () => {
    expect(balances([deliveryLines(delivery), ...close(49_000)])).toMatchObject({
      cash_box: 49_000,
      customer_deposit: 1000,
      fee_revenue: 5000,
    });
  });

  test("إلغاء التسليم قبل الإقفال يمحو أثره كله", () => {
    const lines = deliveryLines(delivery);
    expect(balances([lines, reversed(lines)])).toEqual({});
  });

  test("إلغاؤه بعد الإقفال يحفظ النقد أمانة، ولا يرد عمولة دُفعت", () => {
    const cancelled = cancelledDeliveryLines({ ...delivery, commission: 0 });
    expect(balances([deliveryLines(delivery), ...close(48_000), cancelled])).toEqual({
      cash_box: 48_000,
      customer_deposit: 50_000,
      commission_expense: 2000,
    });
  });
});

test("أجرة مدفوعة مسبقاً تُخصم من مستحق التاجر، ولا يقبض المندوب شيئاً", () => {
  expect(balances([deliveryLines({ ...delivery, cash: 0 })])).toEqual({
    merchant_due: -5000,
    fee_revenue: 5000,
    commission_expense: 2000,
    courier_commission: 2000,
  });
});

test("العمولة لا تزيد على ما بذمته، فلا ندفع له من نقد غيره", () => {
  expect(commissionNow(0, 2000)).toBe(0);
  expect(commissionNow(1500, 2000)).toBe(1500);
  expect(commissionNow(50_000, 2000)).toBe(2000);
});

test("مجموع العدّ من فئاته، والفارغ صفر", () => {
  expect(totalOf({ "50000": 72, "25000": 40, "10000": 21, "5000": 4, "1000": 1, "500": 2 })).toBe(
    4_832_000,
  );
  expect(totalOf({})).toBe(0);
});
