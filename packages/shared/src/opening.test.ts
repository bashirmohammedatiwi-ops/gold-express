import { describe, expect, test } from "vitest";
import { ACCOUNT_KINDS, type AccountKind, isBalanced, type PostedLines } from "./money.ts";
import {
  correctedDue,
  isTooManyMissing,
  neverDelivered,
  type OpeningLine,
  officeCash,
  officeGaps,
  openingBox,
  openingCourier,
  openingDebt,
  openingDue,
  openingLineProblem,
  openingWait,
} from "./opening.ts";

const NAJAF = 1;
const [A, B, C] = [11, 12, 13];
const CASHIER = "cashier";
const box = { account: "cash_box", branchId: NAJAF, userId: CASHIER } as const;

/** مجموع كل حساب بعد القيود، بلا ما بقي صفراً */
function sums(entries: PostedLines[]): Partial<Record<AccountKind, number>> {
  for (const { lines } of entries) expect(isBalanced(lines)).toBe(true);
  const lines = entries.flatMap((entry) => entry.lines);
  const total = (kind: AccountKind) =>
    lines.reduce((sum, { account, change }) => sum + (account === kind ? change : 0), 0);
  return Object.fromEntries(
    ACCOUNT_KINDS.map((kind) => [kind, total(kind)]).filter(([, sum]) => sum !== 0),
  );
}
const wholeBranch = [
  openingDue(NAJAF, A, 700_000),
  openingDue(NAJAF, A, 500_000),
  openingDue(NAJAF, B, 850_000),
  openingDue(NAJAF, C, -40_000),
  ...openingBox(box, 1_480_000, 1_500_000),
  openingCourier(NAJAF, "absent", { owed: 300_000, commission: 25_000 }),
];

describe("حالات تبويب «نقل البيانات»", () => {
  test("ن1 ون2: فرع كامل، ومصرف الإدارة", () => {
    expect(sums(wholeBranch)).toEqual({
      merchant_due: 2_010_000,
      cash_box: 1_480_000,
      difference: 320_000,
      courier_commission: 25_000,
      opening_balance: -235_000,
    });
    const office = { kind: "opening" as const, lines: officeCash({ account: "bank" }, 900_000) };
    expect(sums([...wholeBranch, office])).toMatchObject({
      bank: 900_000,
      opening_balance: 665_000,
    });
  });

  test("ن3: صندوق زائد", () => {
    const drawer = { ...box, account: "old_cash" } as const;
    expect(sums(openingBox(drawer, 1_530_000, 1_500_000))).toEqual({
      ...{ old_cash: 1_530_000, customer_deposit: 30_000, opening_balance: 1_500_000 },
    });
    expect(sums(openingBox(box, 1_530_000, 1_500_000))).toEqual({
      cash_box: 1_530_000,
      customer_deposit: 30_000,
      opening_balance: 1_500_000,
    });
  });

  test("ن4 ون5 ون26: تصحيح ما للتاجر", () => {
    expect(sums([...wholeBranch, correctedDue(NAJAF, B, 50_000)]).opening_balance).toBe(-285_000);
    expect(sums([correctedDue(NAJAF, A, -50_000)])).toEqual({
      merchant_due: -50_000,
      opening_balance: 50_000,
    });
  });

  test("ن8 ون23: سُجلت مسلّمة وهي في المخزن", () => {
    const about = { cash: 50_000, fee: 5_000, boxOwnerId: CASHIER };
    const undone = (missing: number) => sums([neverDelivered(NAJAF, A, { ...about, missing })]);
    expect(undone(0)).toEqual({
      merchant_due: -45_000,
      customer_deposit: 50_000,
      opening_balance: -5_000,
    });
    expect(undone(50_000)).toEqual({
      merchant_due: -45_000,
      difference: -50_000,
      opening_balance: -5_000,
    });
    expect(undone(20_000)).toEqual({
      merchant_due: -45_000,
      difference: -20_000,
      customer_deposit: 30_000,
      opening_balance: -5_000,
    });
  });

  test("ن9: كم يغيب عن المسح", () => {
    expect(isTooManyMissing(7, 412)).toBe(false);
    expect(isTooManyMissing(9, 412)).toBe(true);
    expect(isTooManyMissing(21, 5_000)).toBe(true);
  });

  test("ن16 ون27: نقد من فرع لم ينتقل، ودين موظف", () => {
    const cash = officeCash({ account: "cash_box", branchId: null, userId: "hq" }, 2_000_000);
    expect(sums([{ kind: "old_branch_cash", lines: cash }])).toEqual({
      cash_box: 2_000_000,
      opening_balance: 2_000_000,
    });
    expect(sums([openingDebt(NAJAF, "worker", 120_000)])).toEqual({
      employee_debt: 120_000,
      opening_balance: 120_000,
    });
  });

  test("ن19 ون27: أرقام الإدارة تكشف تاجراً وهمياً، ودين الموظف لا يغيّرها", () => {
    const office = { merchants: 2_010_000, held: 235_000 };
    const real = { merchants: 2_010_000, opening: -235_000, debts: 0 };
    expect(officeGaps(real, office)).toEqual([]);
    expect(officeGaps({ ...real, opening: -115_000, debts: 120_000 }, office)).toEqual([]);
    const forged = { merchants: 7_010_000, opening: -5_235_000, debts: 0 };
    expect(officeGaps(forged, office)).toEqual([
      { code: "merchants", batch: 7_010_000, office: 2_010_000 },
      { code: "held", batch: 5_235_000, office: 235_000 },
    ]);
  });

  test("ن21: سطر شحنة لا تزال مفتوحة", () => {
    const line: OpeningLine = {
      ...{ cash: 60_000, fee: 5_000, net: 55_000, hasNumber: true },
      ...{ isSigned: true, openNet: null },
    };
    expect(openingLineProblem(line)).toBeNull();
    expect(openingLineProblem({ ...line, net: 60_000 })).toMatch(/لا يساوي/);
    const open = { ...line, openNet: 55_000 };
    expect(openingLineProblem(open)).toMatch(/لا تزال مفتوحة/);
    expect(openingLineProblem({ ...open, net: -55_000 })).toBeNull();
    expect(openingLineProblem({ ...open, net: -50_000 })).toMatch(/55000/);
    expect(openingLineProblem({ ...open, net: -55_000, isSigned: false })).toMatch(/الخلاف/);
    const balance = { ...line, cash: 0, fee: 0, net: 300_000, hasNumber: false };
    expect(openingLineProblem(balance)).toBeNull();
    expect(openingLineProblem({ ...balance, isSigned: false })).toMatch(/توقيع/);
  });

  test("الساكت يتوقف قديمه وحده، ولا يُخصم من جديده إلا إذا كان القديم عليه", () => {
    const silent = { isConfirmed: true, hasAnswered: false };
    expect(openingWait(810_000, silent)).toBe("merchant");
    expect(openingWait(810_000, { ...silent, hasAnswered: true })).toBeNull();
    expect(openingWait(810_000, { isConfirmed: false, hasAnswered: true })).toBe("office");
    expect(openingWait(-40_000, silent)).toBeNull();
  });
});
