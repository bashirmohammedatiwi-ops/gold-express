import { randomUUID } from "node:crypto";
import {
  type Case,
  type CaseDecision,
  type CourierAppDay,
  type MerchantBalance,
  notesOf,
  type PayoutDetail,
  type Shipment,
  type TakeBackOffer,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { giveTo, startCarrier } from "../../../test/carrier.ts";
import { balances, countCash, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

/** أرجع الزبون قطعة بعد أن سُلّمت: أين يذهب كل دينار، ومتى يُرفض */

let w: BranchWork;
let courier: Person;
let manager: string;
let cashier: string;
let region: string;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  manager = w.cookies.manager;
  cashier = w.cookies.witness;
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("update merchants set allow_partial = true");
});
afterAll(() => w.close());

/** يرسل من النجف، ثم ينقل حسابه إلى البصرة فيُدفع له من صندوقها */
const shopIn = ({ id }: { id: number }) =>
  w.owner.query("update merchants set branch_id = $1 where id = $2", [id, w.shop]);
/** ثلاث قطع بخمسين ألفاً، سُلّمت كلها */
async function delivered(over: object = {}): Promise<string> {
  await shopIn(w.najaf);
  const number = await w.stored({ pieces: 3, ...over });
  await shopIn(w.basra);
  await w.goOut(courier, number);
  await w.proveDoor(number);
  await w.mustAct(w.cookies.courier, number, "deliver");
  return number;
}
/** ومضى يومها: عُدّ نقد المندوب ووصل الصندوق */
async function deliveredYesterday(over: object = {}): Promise<string> {
  const number = await delivered(over);
  await countCash(w, courier, w.cookies.courier);
  await w.passDays(1);
  return number;
}
async function payForDelivery() {
  const payout = await w.must<PayoutDetail>(cashier, "POST", "/api/payouts", {
    merchantId: w.shop,
    amount: null,
    method: "at_branch",
  });
  await w.must(manager, "POST", `/api/payouts/${payout.id}/approve`);
  await w.must(cashier, "POST", `/api/payouts/${payout.id}/hand-over`, {
    receiverName: "علي حسن",
  });
}
const ONE = { pieces: 1, what: "فستان أحمر", refund: 15_000, note: "المقاس صغير، ووافق متجر ليان" };
const url = (number: string) => `/api/shipments/${number}/take-back`;
const back = (number: string, over: object = {}, cookie = manager) =>
  w.call(cookie, "POST", url(number), { requestId: randomUUID(), by: "branch", ...ONE, ...over });
const mustBack = async (...args: Parameters<typeof back>): Promise<string> => {
  const res = await back(...args);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<{ part: string }>().part;
};
const offer = (number: string) => w.must<TakeBackOffer>(manager, "GET", url(number));
const surplus = async (number: string) =>
  (await w.must<{ items: Case[] }>(region, "GET", `/api/cases?number=${number}`)).items.filter(
    ({ kind }) => kind === "cash_surplus",
  );
const decide = (cookie: string, id: number | undefined, decision: CaseDecision, over = {}) =>
  w.call(cookie, "POST", `/api/cases/${id}/decision`, { decision, note: "رجعت القطعة", ...over });
const balance = () => w.must<MerchantBalance>(region, "GET", `/api/merchants/${w.shop}/balance`);
/** الفحص الليلي نفسه. مسح المال بين الاختبارات يصفّر الأرصدة وحدها، فلا يُقارن رصيد بحركته */
const expectClean = async () => {
  const results = await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
  const failed = results.filter(({ failures }) => failures > 0).map(({ code }) => code);
  expect(failed.filter((code) => code !== "account_moves")).toEqual([]);
};
/** رُفض ولم يتغير شيء */
const refused = async (number: string, over: object, code: string, cookie = manager) => {
  const before = await balances(w);
  const res = await back(number, over, cookie);
  expect(res.json().code, res.body).toBe(code);
  expect(await balances(w)).toEqual(before);
  expect((await w.get(number)).status).not.toBe("partially_delivered");
};

describe("في يوم ثانٍ، ونقدها في صندوق الفرع", () => {
  test("تصير الشحنة جزئية، والقطعة راجعاً في المخزن، وثمنها أمانة للزبون", async () => {
    const number = await deliveredYesterday();
    const { statusChangedAt } = await w.get(number);
    expect(await offer(number)).toMatchObject({ by: "branch", isPrepaid: false, stopped: null });
    const part = await mustBack(number);

    expect(await w.get(number)).toMatchObject({
      status: "partially_delivered",
      codAmount: 35_000,
      // يوم تسليمها هو يوم تسليمها، فتقارير الأمس لا تنتقل إلى اليوم
      statusChangedAt,
    });
    expect(await w.get(part)).toMatchObject({
      ...{ direction: "return", status: "at_warehouse", codAmount: 0, pieces: 1 },
      description: "فستان أحمر",
      currentBranchName: "البصرة",
    });
    // للتاجر 45,000 نقصت 15,000. والأجرة والعمولة كما هما، فالتوصيل تم
    expect(await balances(w)).toEqual({
      cash_box: 48_000,
      merchant_due: 30_000,
      customer_deposit: 15_000,
      fee_revenue: 5000,
      commission_expense: 2000,
    });
    expect(await balance()).toMatchObject({ due: 30_000, available: 30_000 });
    await expectClean();
  });

  test("يخرج المبلغ للزبون بقضيته: يوافق من أرجعها، ويصرفه أمين الصندوق وحده", async () => {
    const number = await deliveredYesterday();
    await mustBack(number);
    const [deposit] = await surplus(number);
    expect(deposit).toMatchObject({ value: 15_000, number });
    expect((await decide(cashier, deposit?.id, "cash_returned")).statusCode).toBe(403);
    expect((await decide(manager, deposit?.id, "approve_return")).statusCode).toBe(200);
    expect((await decide(manager, deposit?.id, "cash_returned")).statusCode).toBe(403);
    expect((await decide(cashier, deposit?.id, "cash_returned")).statusCode).toBe(200);
    expect(await balances(w)).toEqual({
      cash_box: 33_000,
      merchant_due: 30_000,
      fee_revenue: 5000,
      commission_expense: 2000,
    });
    await expectClean();
  });

  test("إلغاء التسليم بعد صرف حق التاجر يترك أمانة، ولو بقي سطر التسليم المدفوع", async () => {
    const number = await delivered();
    await countCash(w, courier, w.cookies.courier);
    await payForDelivery();
    await w.mustAct(manager, number, "cancel_delivery", { note: "الزبون لم يستلم" });
    const [deposit] = await surplus(number);
    expect(deposit?.value).toBe(50_000);
    const result = await decide(manager, deposit?.id, "kept_goods");
    expect(result.statusCode, result.body).toBe(200);
    expect(await balances(w)).toMatchObject({ compensation_recovery: 50_000 });
    expect(await balances(w)).not.toHaveProperty("customer_deposit");
    expect((await decide(manager, deposit?.id, "kept_goods")).json().code).toBe("case_closed");
    await expectClean();
  });

  test("أمانتها ثمن ما رجع: لا تصير للشركة، ولا تُسقط عمولة المندوب", async () => {
    const number = await deliveredYesterday();
    await mustBack(number);
    const [deposit] = await surplus(number);
    expect((await decide(region, deposit?.id, "kept_goods")).json().code).toBe("delivery_stands");
    const never = await decide(region, deposit?.id, "never_collected", { amount: 1000 });
    expect(never.statusCode).toBe(422);
    expect(await balances(w)).toMatchObject({ customer_deposit: 15_000, commission_expense: 2000 });
  });

  test("نقص المندوب كان من هذه القطعة: يسقط من نقصه، ولا يعود للزبون ما لم يدفعه", async () => {
    const number = await delivered();
    await countCash(w, courier, w.cookies.courier, 15_000);
    await mustBack(number);
    const [deposit] = await surplus(number);
    expect((await decide(region, deposit?.id, "never_collected")).statusCode).toBe(200);
    expect(await balances(w)).toEqual({
      cash_box: 33_000,
      merchant_due: 30_000,
      fee_revenue: 5000,
      commission_expense: 2000,
    });
    await expectClean();
  });

  test("مدفوعة مسبقاً: ترجع القطعة ولا يتحرك دينار", async () => {
    const number = await delivered({ codAmount: 0, declaredValue: 60_000 });
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    expect(await offer(number)).toMatchObject({ isPrepaid: true, stopped: null });
    const before = await balances(w);
    expect((await back(number)).json().fields).toHaveProperty("refund");
    await mustBack(number, { refund: 0 });
    expect(await balances(w)).toEqual(before);
    expect(await surplus(number)).toEqual([]);
  });
});

describe("قبل عدّ نقده", () => {
  test("أعاد المندوب المبلغ من يده: ينقص ما عليه، ثم يُعدّ الباقي فيطابق", async () => {
    const number = await delivered();
    expect(await offer(number)).toMatchObject({
      by: "courier",
      courierName: (await w.get(number)).courierName,
      stopped: null,
    });
    await mustBack(number, { by: "courier" });
    expect(await balances(w)).toEqual({
      courier_cash: 35_000,
      merchant_due: 30_000,
      fee_revenue: 5000,
      commission_expense: 2000,
      courier_commission: 2000,
    });
    const day = await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
    expect(day).toMatchObject({ cash: 35_000, commission: 2000 });
    expect(await surplus(number)).toEqual([]);
    await countCash(w, courier, w.cookies.courier);
    expect(await balances(w)).toMatchObject({ cash_box: 33_000, merchant_due: 30_000 });
    expect(await balance()).toMatchObject({ due: 30_000, available: 30_000 });
    await expectClean();
  });

  test("صُحّح تسليمها بعدها: يُمحى مالها كله، والاتفاق على القطعة باق كأي اتفاق", async () => {
    const number = await delivered();
    const part = await mustBack(number, { by: "courier" });
    const res = await w.act(manager, number, "correct_delivery", { note: "شحنة أخرى" });
    expect(res.statusCode, res.body).toBe(200);
    expect(await balances(w)).toEqual({});
    expect(await w.get(number)).toMatchObject({
      status: "out_for_delivery",
      codAmount: 35_000,
    });
    expect((await w.get(part)).status).toBe("cancelled");
    await expectClean();
  });

  test("الفرع لا يعيد نقداً لم يصله", async () => {
    await refused(await delivered(), {}, "cash_with_courier");
  });

  test("ونقده يُعدّ الآن: ينتظر تثبيت العدّ", async () => {
    const number = await delivered();
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    // ناقص، فينتظر جواب المندوب
    const counted = await w.call(cashier, "POST", `/api/couriers/${courier.id}/cash-counts`, {
      notes: notesOf(40_000),
    });
    expect(counted.statusCode, counted.body).toBe(200);
    expect((await offer(number)).stopped).toContain("يُعدّ نقد المندوب الآن");
    for (const by of ["courier", "branch"]) await refused(number, { by }, "cash_waiting");
  });

  test("لا يظهر المبلغ لمن سيعدّ النقد، لا في العرض ولا في شحنتها", async () => {
    const number = await delivered();
    const amounts = /(?<!\d)(15|35|50),?000(?!\d)/;
    expect(JSON.stringify(await offer(number))).not.toMatch(amounts);
    await mustBack(number, { by: "courier" });
    const seen = await w.must<Shipment>(cashier, "GET", `/api/shipments/${number}`);
    expect(seen.codAmount).toBeNull();
    expect(JSON.stringify(seen)).not.toMatch(amounts);
  });
});

describe("المبلغ مخفي عمن سيشهد على عدّه", () => {
  test("كل سبب آخر للرفض يسبق المبلغ، فلا يُعرف بالتجربة", async () => {
    const number = await delivered();
    for (const refund of [1000, 49_750, 50_250, 900_000]) {
      expect((await back(number, { refund })).json().code).toBe("cash_with_courier");
      const pieces = await back(number, { refund, by: "courier", pieces: 3 });
      expect(pieces.json().fields).toHaveProperty("back.pieces");
    }
  });

  test("«أكثر من مبلغها» يُسجل باسمه للإدارة وحدها، ثم يقف السؤال", async () => {
    const number = await delivered();
    const ask = (refund: number) => back(number, { refund, by: "courier" });
    for (const refund of [800_000, 400_000, 100_000]) {
      expect((await ask(refund)).json().fields).toHaveProperty("refund");
    }
    // ولو كان الرابع صحيحاً
    for (const refund of [50_250, 15_000]) {
      expect((await ask(refund)).json().code).toBe("asked_too_much");
    }
    const { rows } = await w.owner.query(
      `select branch_id, after->>'amount' as amount from audit_log
       where action = 'cash.refund_too_high' and entity_id = $1 order by id`,
      [number],
    );
    expect(rows).toEqual(
      ["800000", "400000", "100000"].map((amount) => ({ branch_id: null, amount })),
    );
    expect((await w.get(number)).status).toBe("delivered");
    expect(await balances(w)).toMatchObject({ courier_cash: 50_000 });
    // عُدّ نقده، فلا سر بعدها
    await countCash(w, courier, w.cookies.courier);
    await w.passDays(1);
    await mustBack(number);
  });
});

describe("يُرفض", () => {
  test("ثُبّت عدّ المندوب قبل أن يحفظ الموظف: لا يُعاد المبلغ من يده ومن الصندوق معاً", async () => {
    const number = await deliveredYesterday();
    await refused(number, { by: "courier" }, "closing_approved");
  });

  test("استلم التاجر حقها، ولو خرجت دفعته في الطريق", async () => {
    const number = await deliveredYesterday();
    await payForDelivery();
    expect((await offer(number)).stopped).toContain("استلم التاجر حقها");
    await refused(number, {}, "already_paid");
  });

  test("وطلب لم يخرج من الصندوق بعد ينقص، ولا يُرفض", async () => {
    const number = await deliveredYesterday();
    const payout = await w.must<PayoutDetail>(cashier, "POST", "/api/payouts", {
      ...{ merchantId: w.shop, amount: null, method: "at_branch" },
    });
    expect(payout.amount).toBe(45_000);
    await mustBack(number);
    expect(await w.must<PayoutDetail>(cashier, "GET", `/api/payouts/${payout.id}`)).toMatchObject({
      amount: 30_000,
      lineCount: 1,
    });
    await expectClean();
  });

  test("الطلب نفسه مرتين: راجع واحد ومبلغ واحد. وطلب ثانٍ على ما صار جزئياً يُرفض", async () => {
    const number = await deliveredYesterday();
    const requestId = randomUUID();
    const part = await mustBack(number, { requestId });
    const after = await balances(w);
    expect(await mustBack(number, { requestId })).toBe(part);
    expect((await back(number)).json().code).toBe("wrong_status");
    expect(await balances(w)).toEqual(after);
    expect(await surplus(number)).toHaveLength(1);
  });

  test("موظفان معاً: ينجح واحد، والآخر يرى أنها صارت جزئية", async () => {
    const number = await deliveredYesterday();
    const other = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }),
    );
    const both = await Promise.all([back(number), back(number, {}, other)]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(await balances(w)).toMatchObject({ customer_deposit: 15_000, merchant_due: 30_000 });
    expect(await surplus(number)).toHaveLength(1);
  });

  test("ومع عدّ نقد المندوب في اللحظة نفسها: المبلغ من مكان واحد", async () => {
    const number = await delivered();
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    const [taken] = await Promise.all([
      back(number, { by: "courier" }),
      w.call(cashier, "POST", `/api/couriers/${courier.id}/cash-counts`, {
        notes: notesOf(48_000),
      }),
    ]);
    const { courier_cash = 0, customer_deposit = 0, merchant_due } = await balances(w);
    expect(customer_deposit).toBe(0);
    if (taken.statusCode === 200) {
      expect(merchant_due).toBe(30_000);
    } else {
      expect(["cash_waiting", "closing_approved"]).toContain(taken.json().code);
      expect([courier_cash, merchant_due]).toEqual([0, 45_000]);
    }
    await expectClean();
  });

  test("كلها ليست قطعة، ولا يعود أكثر من مبلغها", async () => {
    const number = await deliveredYesterday();
    const fields = async (over: object) => (await back(number, over)).json().fields;
    expect(await fields({ pieces: 3 })).toHaveProperty("back.pieces");
    expect(await fields({ refund: 0 })).toHaveProperty("refund");
    expect(await fields({ refund: 50_250 })).toHaveProperty("refund");
    expect(await fields({ note: "" })).toHaveProperty("note");
    expect((await w.get(number)).status).toBe("delivered");
  });

  test("تاجر لا يقبل أن يأخذ الزبون قسماً", async () => {
    const number = await deliveredYesterday();
    await w.owner.query("update merchants set allow_partial = false");
    expect((await offer(number)).stopped).toContain("لا يقبل هذا التاجر");
    await refused(number, {}, "partial_not_allowed");
  });

  test("شركة توصيل سلّمتها: ليس عندنا نقدها ولا مندوبها", async () => {
    await shopIn(w.najaf);
    const id = await startCarrier(w, "manual");
    const number = await w.stored({ pieces: 3 });
    await giveTo(w, id, number);
    await w.owner.query("update shipments set status = 'delivered' where number = $1", [number]);
    expect((await offer(number)).stopped).toContain("لم يسلّمها مندوب");
    await refused(number, {}, "with_carrier");
  });

  test("منها أمانة لم تُحسم: قبض المندوب أكثر من مبلغها", async () => {
    const number = await deliveredYesterday();
    await w.owner.query(
      `insert into cases (kind, level, value, note, shipment_id, branch_id, due_at)
       select 'cash_surplus', 1, 5000, 'زيادة', id, $2, now() from shipments where number = $1`,
      [number, w.basra.id],
    );
    expect((await offer(number)).stopped).toContain("تُحسم قضيتها أولاً");
    await refused(number, {}, "deposit_open");
  });

  test("سُلّمت في النظام القديم: لا قيد لها عندنا يُعكس", async () => {
    await shopIn(w.najaf);
    const number = await w.stored({ pieces: 3 });
    await w.owner.query("update shipments set status = 'delivered' where number = $1", [number]);
    await refused(number, {}, "no_delivery");
  });

  test("ما لم يُسلَّم بعد، ومن ليس له، وفرع آخر", async () => {
    await shopIn(w.najaf);
    const stored = await w.stored({ pieces: 3 });
    expect((await back(stored)).json().code).toBe("wrong_status");
    const number = await deliveredYesterday();
    for (const cookie of [cashier, w.cookies.store, w.cookies.courier]) {
      expect((await back(number, {}, cookie)).statusCode).toBe(403);
      expect((await w.call(cookie, "GET", url(number))).statusCode).toBe(403);
    }
    expect((await back(number, {}, w.cookies.mosulManager)).statusCode).toBe(404);
    expect((await w.call(w.cookies.mosulManager, "GET", url(number))).statusCode).toBe(404);
    expect((await w.get(number)).status).toBe("delivered");
  });
});

test("إلغاء التسليم كله بعدها: تنتظر حسم أمانتها، ثم يُلغى الباقي وحده", async () => {
  const number = await deliveredYesterday();
  await mustBack(number);
  const cancel = () => w.act(manager, number, "cancel_delivery", { note: "ينكر أنه استلم" });
  expect((await cancel()).json().code).toBe("deposit_open");
  const [deposit] = await surplus(number);
  await decide(manager, deposit?.id, "approve_return");
  await decide(cashier, deposit?.id, "cash_returned");
  expect((await cancel()).statusCode).toBe(200);
  // خرج 15,000 من قبل، فالأمانة ما بقي منها
  expect(await balances(w)).toEqual({
    cash_box: 33_000,
    customer_deposit: 35_000,
    commission_expense: 2000,
  });
  await expectClean();
});

test("تقرير الفرع: المقبوض ينقص في يوم التسليم، ولا يُحسب تسليم جديد", async () => {
  const number = await deliveredYesterday();
  const day = async () =>
    (
      await w.owner.query(
        `select sum(collected)::int as collected, sum(delivered)::int as delivered
         from branch_days where branch_id = $1`,
        [w.basra.id],
      )
    ).rows[0];
  const before = await day();
  await mustBack(number);
  expect(await day()).toEqual({ ...before, collected: before.collected - 15_000 });
});
