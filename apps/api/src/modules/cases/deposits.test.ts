import type { Case, CaseDecision, CaseDetail, ChargeDetail } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

/** أمانة شحنة أُلغي تسليمها: كل طريقة تنتهي بها غير إعادتها لصاحبها */

let w: BranchWork;
let hq: string;
let region: string;
let manager: string;

beforeAll(async () => {
  w = await createBranchWork();
  hq = w.cookies.admin;
  manager = w.cookies.manager;
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const SHORT_10 = { "25000": 1, "10000": 1, "1000": 3 };
const NOTHING = {};

/** 50,000 سُجلت مقبوضة، وسلّم المندوب ما في العدّ، ثم أُلغي التسليم */
async function cancelled(notes: object = SHORT_10) {
  const { courier } = w.people;
  const number = await w.stored();
  await w.goOut(courier, number);
  await w.mustAct(w.cookies.courier, number, "deliver");
  await w.closeDay(courier);
  const { id } = await w.must<{ id: number }>(
    w.cookies.witness,
    "POST",
    `/api/couriers/${courier.id}/cash-counts`,
    { notes },
  );
  const ended = await w.call(w.cookies.courier, "POST", `/api/cash-closings/${id}/answer`, {
    answer: "agreed",
  });
  const shortage: number = ended.json().caseId;
  await w.mustAct(manager, number, "cancel_delivery", { note: "الزبون لم يستلم" });
  const { items } = await w.must<{ items: Case[] }>(hq, "GET", `/api/cases?number=${number}`);
  const deposit = items.find(({ kind }) => kind === "cash_surplus")?.id ?? 0;
  return { number, shortage, deposit };
}
const read = (id: number, cookie = hq) => w.must<CaseDetail>(cookie, "GET", `/api/cases/${id}`);
const decide = (cookie: string, id: number, decision: CaseDecision, over: object = {}) =>
  w.call(cookie, "POST", `/api/cases/${id}/decision`, { decision, note: "ثبت بالورق", ...over });
const mustDecide = async (...args: Parameters<typeof decide>) => {
  const res = await decide(...args);
  if (res.statusCode !== 200) throw new Error(`${args[2]}: ${res.body}`);
};
const unexplained = async () =>
  (await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"))).filter(
    // مسح المال بين الاختبارات يصفّر الأرصدة وحدها، فلا يُقارن هنا رصيد بحركته
    ({ code, failures }) => failures > 0 && code !== "account_moves",
  );

describe("لم يُقبض النقد أصلاً", () => {
  test("ت13ج: لم يسلّم شيئاً، فيسقط نقصه كله وتعود عمولته", async () => {
    const { shortage, deposit } = await cancelled(NOTHING);
    await mustDecide(hq, deposit, "never_collected");
    expect(await balances(w)).toEqual({});
    expect(await read(shortage)).toMatchObject({ outcome: "never_collected" });
    expect(await read(deposit)).toMatchObject({ outcome: "never_collected", value: 50_000 });
  });

  test("سُلّمت من جديد في الدقيقة نفسها: القرار على التسليم الذي تركها، لا على الجديد", async () => {
    const { number, shortage, deposit } = await cancelled(NOTHING);
    await w.goOut(w.people.courier2, number);
    await w.accept(w.people.courier2);
    await w.mustAct(w.cookies.courier2, number, "deliver");
    await mustDecide(hq, deposit, "never_collected");
    expect(await read(shortage)).toMatchObject({ outcome: "never_collected" });
    // بقي التسليم الثاني وحده
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000 });
    expect(await balances(w)).not.toHaveProperty("customer_deposit");
    expect(await unexplained()).toEqual([]);
  });

  test("ت12ج: جزء منه لم يُقبض، والباقي ينتظر صاحبه", async () => {
    const { shortage, deposit } = await cancelled();
    const res = await decide(region, deposit, "never_collected", { amount: 20_000 });
    expect(res.json().fields.amount).toContain("12,000");
    await mustDecide(region, deposit, "never_collected", { amount: 4_000 });
    expect(await read(shortage)).toMatchObject({ closedAt: null, value: 6_000 });
    expect(await read(deposit)).toMatchObject({ closedAt: null, value: 46_000 });
    await mustDecide(region, deposit, "never_collected", { amount: 8_000 });
    expect(await read(shortage)).toMatchObject({ outcome: "never_collected" });
    expect(await balances(w)).toEqual({ cash_box: 38_000, customer_deposit: 38_000 });
    // أُخذت العمولة مرة، فلا تُؤخذ ثانية
    expect((await decide(region, deposit, "never_collected", { amount: 250 })).statusCode).toBe(
      422,
    );
    expect(await unexplained()).toEqual([]);
  });

  test("نقص حُسم على الشركة من قبل: تُعاد خسارتها", async () => {
    const { shortage, deposit } = await cancelled();
    await mustDecide(region, shortage, "company_bears");
    expect(await balances(w)).toMatchObject({ difference_expense: 10_000 });
    await mustDecide(region, deposit, "never_collected", { amount: 10_000 });
    expect(await balances(w)).toEqual({
      cash_box: 38_000,
      customer_deposit: 40_000,
      commission_expense: 2_000,
    });
    expect((await read(shortage)).lateCash).toBeNull();
  });

  test("فوق حد المدير يقرره من فوقه، وصاحب النقد لا يقرر", async () => {
    await w.must(hq, "PUT", "/api/work-rules", {
      branchId: null,
      rules: { waiveLimit: 40_000 },
      daysOff: null,
    });
    const { deposit } = await cancelled();
    expect((await read(deposit, manager)).decisions).not.toContain("never_collected");
    expect((await decide(manager, deposit, "never_collected")).statusCode).toBe(403);
    expect((await decide(w.cookies.courier, deposit, "kept_goods")).statusCode).not.toBe(200);
  });
});

test("ت12ب: احتفظ من دفع بالبضاعة، فالمبلغ للشركة كله", async () => {
  const { deposit } = await cancelled();
  expect((await decide(manager, deposit, "kept_goods", { amount: 1_000 })).statusCode).toBe(422);
  await mustDecide(manager, deposit, "kept_goods");
  expect(await balances(w)).toMatchObject({ compensation_recovery: 50_000 });
  expect(await balances(w)).not.toHaveProperty("customer_deposit");
  expect((await decide(manager, deposit, "kept_goods")).json().code).toBe("case_closed");
});

test("ت12هـ: بعد 90 يوماً للشركة بقرار الإدارة، وإذا ظهر من دفع عادت أمانة", async () => {
  const { deposit } = await cancelled();
  expect((await decide(hq, deposit, "unclaimed")).statusCode).toBe(403);
  await w.owner.query("update cases set created_at = now() - interval '91 days' where id = $1", [
    deposit,
  ]);
  expect((await decide(region, deposit, "unclaimed")).statusCode).toBe(403);
  await mustDecide(hq, deposit, "unclaimed");
  expect(await balances(w)).toMatchObject({ compensation_recovery: 50_000 });
  expect((await decide(manager, deposit, "payer_found")).statusCode).toBe(403);
  await mustDecide(hq, deposit, "payer_found");
  expect(await balances(w)).toMatchObject({ customer_deposit: 50_000 });
  expect(await read(deposit)).toMatchObject({ closedAt: null, outcome: null });
  expect((await read(deposit)).decisions).toContain("approve_return");
  expect(await unexplained()).toEqual([]);
});

test("ت12و: دفعها المندوب من ماله، فتسدد ما عليه ولا تزيد", async () => {
  const { shortage, deposit } = await cancelled();
  const signed = { paper: "ور-17" };
  expect((await decide(region, deposit, "covers_debt", signed)).json().code).toBe("no_debt");
  const { id } = await w.must<{ id: number }>(manager, "POST", `/api/cases/${shortage}/charges`, {
    userId: w.people.courier.id,
    ground: "gross_negligence",
    reason: "ترك الحقيبة مفتوحة، ومعها صور الكاميرا",
  });
  const step = (cookie: string, name: string, over: object = {}) =>
    w.must(cookie, "POST", `/api/charges/${id}/steps`, {
      step: name,
      note: "سبب مكتوب",
      paper: null,
      ...over,
    });
  await step(w.cookies.courier, "reply");
  // من يقرر يرى أن في الإقفال نفسه أمانة قد تصغّر النقص
  expect(await w.must(region, "GET", `/api/charges/${id}`)).toMatchObject({ deposits: 50_000 });
  await step(region, "decide", { amount: 10_000, monthlyWage: 50_000, instalment: 5_000 });
  await step(w.cookies.courier, "agree");
  const refused = async (over: object) =>
    (await decide(region, deposit, "covers_debt", over)).json().fields;
  expect(await refused({ amount: 10_000 })).toHaveProperty("paper");
  expect(await refused(signed)).toHaveProperty("amount");
  await mustDecide(region, deposit, "covers_debt", { ...signed, amount: 10_000 });
  const charge = await w.must<ChargeDetail>(hq, "GET", `/api/charges/${id}`);
  expect(charge).toMatchObject({ stage: "settled", remaining: 0 });
  expect(charge.events.at(-1)).toMatchObject({ kind: "from_deposit", paper: "ور-17" });
  expect(await balances(w)).toMatchObject({ customer_deposit: 40_000 });
  expect(await balances(w)).not.toHaveProperty("employee_debt");
  expect(await unexplained()).toEqual([]);
});

test("سداد دينه بحد الإعفاء، وليس لمن ألغى التسليم", async () => {
  const { deposit } = await cancelled();
  const other = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }),
  );
  const mayCover = async (cookie: string) =>
    (await read(deposit, cookie)).decisions.includes("covers_debt");
  const limit = (waiveLimit: number) =>
    w.must(hq, "PUT", "/api/work-rules", {
      branchId: null,
      rules: { waiveLimit },
      daysOff: null,
    });
  await limit(50_000);
  expect(await mayCover(manager)).toBe(false);
  expect(await mayCover(other)).toBe(true);
  await limit(40_000);
  expect(await mayCover(other)).toBe(false);
  expect(await mayCover(region)).toBe(true);
});

test("أمانتان تُصرفان معاً من صندوق يكفي واحدة: الثانية تُرفض بسببها", async () => {
  const first = await cancelled();
  await w.owner.query("delete from courier_days");
  const second = await cancelled();
  const both = [first.deposit, second.deposit];
  for (const id of both) await mustDecide(region, id, "approve_return");
  const person = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  const cashier = await w.signIn(person);
  await putInBox(w, person.id, w.basra.id, 60_000);
  const results = await Promise.all(both.map((id) => decide(cashier, id, "cash_returned")));
  expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
  expect(results.find(({ statusCode }) => statusCode === 409)?.json().code).toBe("box_too_small");
});
