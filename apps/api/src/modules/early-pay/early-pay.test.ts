import {
  type EarlyPay,
  type Merchant,
  type MerchantBalance,
  type MerchantEarlyPay,
  notesOf,
  type PayoutDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { forgetLimits, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { cleanUp } from "../../cleanup.ts";
import { checksSince } from "../ledger-checks/checks.ts";

let w: BranchWork;
let courier: Person;
let accountant: Person;
let admin: string;
let manager: string;
let cashier: string;
let phone = 7_804_000_000;
let shop: number;
let storeId: number;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  ({ admin, manager } = w.cookies);
  accountant = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  cashier = await w.signIn(accountant);
});
beforeEach(async () => {
  await resetMoney(w);
  const merchant = await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
    name: "أزياء البصرة",
    phone: `0${phone++}`,
    branchId: w.basra.id,
    address: null,
    goodsType: null,
    allowOpen: false,
  });
  shop = merchant.id;
  // محاسبته في البصرة، ومتجره يرسل من النجف
  const store = await w.must<{ id: number }>(admin, "POST", `/api/merchants/${shop}/stores`, {
    name: "فرع النجف",
    branchId: w.najaf.id,
    address: null,
  });
  storeId = store.id;
  await setLimit(10_000_000);
});
afterAll(() => w.close());

const setLimit = (limit: number) => w.must(admin, "PUT", "/api/early-pay-limit", { limit });
const post = (cookie: string, path: string, body: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const posted = async <T>(cookie: string, path: string, body: object): Promise<T> => {
  const res = await post(cookie, path, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<T>();
};
const request = (ceiling = 1_000_000, merchantId = shop) =>
  posted<EarlyPay>(manager, `merchants/${merchantId}/early-pay`, { ceiling, note: null });
const APPROVAL = { note: "تاجر نعرفه" };
const grant = async (ceiling = 1_000_000, merchantId = shop): Promise<EarlyPay> => {
  const { id } = await request(ceiling, merchantId);
  return posted(admin, `early-pays/${id}/approve`, { ...APPROVAL, ceiling });
};
const pageOf = () => w.must<MerchantEarlyPay>(manager, "GET", `/api/merchants/${shop}/early-pay`);
const used = async () => (await pageOf()).current?.used;

/** يسلّمها المندوب من هاتفه بإثبات كامل، كما سيرسله تطبيقه */
const deliver = async (count = 1, { isProven = true, codAmount = 50_000 } = {}) => {
  const numbers: string[] = [];
  for (let i = 0; i < count; i++)
    numbers.push(await w.stored({ merchantId: shop, storeId, codAmount }));
  await w.owner.query("delete from courier_days");
  await w.goOut(courier, ...numbers);
  await w.proveDoor(...numbers);
  for (const number of numbers) await w.mustAct(w.cookies.courier, number, "deliver");
  await prove(isProven);
  return numbers;
};
const prove = (isProven = true) =>
  w.owner.query("update merchant_dues set is_proven = $1 where cash_at is null", [isProven]);
const balance = () => w.must<MerchantBalance>(admin, "GET", `/api/merchants/${shop}/balance`);
const ask = () =>
  posted<PayoutDetail>(cashier, "payouts", { merchantId: shop, amount: null, method: "at_branch" });
const approve = ({ id }: PayoutDetail) =>
  posted<PayoutDetail>(manager, `payouts/${id}/approve`, {});
/** صندوق فيه ما يكفي، لأن النقد لم يصل من المندوب بعد */
const fillBox = () => putInBox(w, accountant.id, w.basra.id, 5_000_000);
const hand = ({ id }: PayoutDetail) =>
  posted<PayoutDetail>(cashier, `payouts/${id}/hand-over`, { receiverName: "علي حسن" });
const pay = async () => {
  await fillBox();
  return hand(await approve(await ask()));
};
const bringCash = async (amount: number) => {
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  return posted<{ id: number }>(cashier, `couriers/${courier.id}/cash-counts`, {
    notes: notesOf(amount),
  });
};
/** مستحقه في الدفتر، موجب له وسالب عليه */
const dueOf = async () => {
  const { rows } = await w.owner.query(
    "select -balance as due from accounts where kind = 'merchant_due' and merchant_id = $1",
    [shop],
  );
  return Number(rows[0]?.due ?? 0);
};
const correct = (cookie: string, number: string) =>
  w.act(cookie, number, "correct_delivery", { note: "سُجلت خطأ" });
const cancel = (number: string) =>
  w.mustAct(manager, number, "cancel_delivery", { note: "أعادها الزبون" });

describe("الحالات المتفق عليها للدفع عند التسليم", () => {
  /** شحنة 50,000 دُفع عنها 45,000 قبل إقفال المندوب */
  const paidBeforeCash = async (): Promise<string> => {
    await grant();
    const [number = ""] = await deliver();
    await pay();
    return number;
  };
  const now = async () => ({ due: await dueOf(), used: await used() });

  test("قبل إقفال المندوب: لا مستحق، والمبلغ محسوب من السقف حتى يصل نقده", async () => {
    await paidBeforeCash();
    expect(await now()).toEqual({ due: 0, used: 45_000 });
    await bringCash(48_000);
    expect(await now()).toEqual({ due: 0, used: 0 });
  });

  test("رصيد قديم ينتظر: لا يأكل من السقف، ولا يخفي ديناً جاهزاً", async () => {
    await grant();
    const old = (number: string, amount: number, waitsFor: string | null) =>
      w.owner.query(
        `insert into merchant_dues (kind, merchant_id, branch_id, old_number, amount, cash, fee,
           cash_at, at, waits_for)
         values ('opening', $1, $2, $3, $4, 0, 0, now(), now(), $5)`,
        [shop, w.basra.id, number, amount, waitsFor],
      );
    await old("Q-1", -55_000, "shipment");
    expect(await used()).toBe(0);
    await old("Q-2", 850_000, "answer");
    await old("Q-3", -100_000, null);
    expect(await used()).toBe(100_000);
  });

  test("سلّم المندوب ناقصاً: النقص عليه، ولا شيء على التاجر", async () => {
    await paidBeforeCash();
    const { id } = await bringCash(38_000);
    await posted(w.cookies.courier, `cash-closings/${id}/answer`, { answer: "agreed" });
    expect(await now()).toEqual({ due: 0, used: 0 });
  });

  test("انقطع المندوب وأُقفل إدارياً: لا شيء على التاجر", async () => {
    await paidBeforeCash();
    await posted(manager, `couriers/${courier.id}/absence`, { note: "هاتفه مغلق" });
    const { rows } = await w.owner.query(
      "update cases set created_at = created_at - interval '25 hours' returning id",
    );
    await posted(manager, `cases/${rows[0].id}/decision`, {
      decision: "settle_absent",
      note: "انقطع",
    });
    expect(await now()).toEqual({ due: 0, used: 0 });
  });

  test("صُحح التسليم قبل الإقفال: يصير عليه المبلغ، ولا يصححه المشرف وحده", async () => {
    const number = await paidBeforeCash();
    await w.owner.query(
      `update roles set permissions = array_append(permissions, 'shipments.resolve') where key = 'supervisor'`,
    );
    expect((await correct(w.cookies.supervisor, number)).statusCode).toBe(403);
    expect((await correct(manager, number)).statusCode).toBe(200);
    expect(await now()).toEqual({ due: -45_000, used: 45_000 });
    expect(await balance()).toMatchObject({ due: -45_000, owes: 45_000, waiting: 0 });
  });

  test("أُلغي بعد الإقفال: يصير عليه المبلغ، ويُخصم من القادم", async () => {
    const number = await paidBeforeCash();
    await bringCash(48_000);
    await cancel(number);
    expect(await now()).toEqual({ due: -45_000, used: 45_000 });
  });

  test("أجرة مدفوعة مسبقاً بلا نقد: لا دفع، والأجرة عليه حتى يغطيها رصيده", async () => {
    await grant();
    await deliver(1, { codAmount: 0 });
    expect(await now()).toEqual({ due: -5000, used: 5000 });
    expect(await balance()).toMatchObject({ available: 0, owes: 5000 });
  });

  test("لم يبقَ في السقف ما يسع شحنة جديدة: تنتظر نقدها", async () => {
    await grant();
    await deliver(1, { codAmount: 985_000 });
    await pay();
    await deliver();
    expect(await used()).toBe(980_000);
    expect(await balance()).toMatchObject({ available: 0, waiting: 45_000 });
  });

  test("دُفعت ثم صُححت ثم سُلّمت من جديد: لا دفع ثانٍ، وتبقى محسوبة حتى يصل نقدها", async () => {
    const number = await paidBeforeCash();
    await correct(manager, number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    await prove();
    expect(await now()).toEqual({ due: 0, used: 45_000 });
    expect(await balance()).toMatchObject({ available: 0, owes: 0 });
    await bringCash(48_000);
    expect(await now()).toEqual({ due: 0, used: 0 });
  });
});

test("صُحح التسليم ومال التاجر مع حامله ثم عاد به: لا شيء للتاجر ولا عليه", async () => {
  await grant();
  const [number = ""] = await deliver();
  await fillBox();
  const { id } = await posted<PayoutDetail>(cashier, "payouts", {
    ...{ merchantId: shop, amount: null, method: "sent" },
  });
  await posted(manager, `payouts/${id}/approve`, {});
  await posted(cashier, `payouts/${id}/send`, { carrierId: w.people.courier2.id });
  expect((await correct(manager, number)).statusCode).toBe(200);
  expect(await brokenDues()).toEqual([]);
  const back = await posted<PayoutDetail>(cashier, `payouts/${id}/bring-back`, { note: "مغلق" });
  // لم يبقَ له فيها شيء، فلا تخرج مرة ثانية
  expect(back).toMatchObject({ status: "cancelled", amount: 0 });
  expect(await brokenDues()).toEqual([]);
  expect(await balance()).toMatchObject({ due: 0, owes: 0, reserved: 0, waiting: 0 });
  // وتسليمها من جديد يُدفع كأي تسليم
  await w.mustAct(w.cookies.courier, number, "deliver");
  await prove();
  expect(await balance()).toMatchObject({ available: 45_000, owes: 0 });
  await bringCash(48_000);
  expect(await balance()).toMatchObject({ due: 45_000, available: 45_000 });
  expect(await brokenDues()).toEqual([]);
});

/** ما يقوله فحص الدفتر الليلي عن أسطر التجار */
const brokenDues = async () => {
  const check = checksSince(new Date(0)).merchant_dues;
  const { rows } = await w.db.asSystem((tx) => tx.execute(check));
  return rows;
};

describe("ما يُدفع قبل وصول نقده", () => {
  test("بقي من السقف 50,000 وسُلّمت ثلاث: واحدة جاهزة، وهي الأقدم", async () => {
    await grant(50_000);
    const [oldest] = await deliver(3);
    expect(await balance()).toMatchObject({ available: 45_000, waiting: 90_000 });
    const payout = await ask();
    expect(payout.lines).toMatchObject([{ number: oldest, isEarly: true, place: "reserved" }]);
    expect(payout).toMatchObject({ earlyCount: 1, takenCount: 0 });
    expect(await balance()).toMatchObject({ available: 0, waiting: 90_000, reserved: 45_000 });
  });

  test("ما سُلّم بلا إثبات، أو قبل الموافقة، ينتظر نقده", async () => {
    await deliver();
    await grant();
    expect(await balance()).toMatchObject({ available: 0, waiting: 45_000 });
    await deliver(1, { isProven: false });
    expect(await balance()).toMatchObject({ available: 0, waiting: 90_000 });
  });

  test("ما حجزته قضية لا يُدفع قبل نقده، ويعود جاهزاً إذا أُغلقت", async () => {
    await grant();
    const [number = ""] = await deliver();
    expect(await balance()).toMatchObject({ available: 45_000, held: 0 });
    const { id } = await w.must<{ id: number }>(admin, "POST", "/api/cases", {
      ...{ kind: "denied_delivery", number, branchId: w.basra.id, value: 0 },
      ...{ courierId: null, merchantId: null, heldById: null, note: "يقول الزبون لم تصل" },
    });
    expect(await balance()).toMatchObject({ available: 0, held: 45_000 });
    await fillBox();
    const res = await post(cashier, "payouts", {
      ...{ merchantId: shop, amount: null, method: "at_branch" },
    });
    expect(res.json()).toMatchObject({ code: "nothing_ready" });
    await posted(manager, `cases/${id}/steps`, {
      ...{ step: "close", outcome: "not_proven", note: "اتصلنا بالزبون فأكد وصولها" },
    });
    expect((await hand(await approve(await ask()))).amount).toBe(45_000);
  });

  test("يظهر بين التجار الجاهزين للدفع بما يسعه سقفه", async () => {
    await grant(50_000);
    await deliver(2);
    const list = await w.must(cashier, "GET", `/api/payable-merchants?branchId=${w.basra.id}`);
    expect(list).toMatchObject([{ merchantId: shop, available: 45_000, shipments: 1 }]);
  });

  test("أُنزل السقف والدفعة تنتظر الموافقة: يخرج منها الأحدث الزائد", async () => {
    await grant();
    const [oldest] = await deliver(3);
    const payout = await ask();
    expect(payout.amount).toBe(135_000);
    await grant(100_000);
    const approved = await approve(payout);
    expect(approved).toMatchObject({ status: "approved", amount: 90_000, lineCount: 2 });
    expect(approved.lines[0]).toMatchObject({ number: oldest });
    expect(await balance()).toMatchObject({ reserved: 90_000, waiting: 45_000 });
  });
});

describe("من يقرر", () => {
  test("لا يعمل قبل سقف الشركة، ولا يوافق من أعدّ الطلب ولا مدير الفرع", async () => {
    await forgetLimits(w);
    expect(await pageOf()).toMatchObject({ isOpen: false, canRequest: false });
    const body = { ceiling: 500_000, note: null };
    const path = `merchants/${shop}/early-pay`;
    expect((await post(manager, path, body)).json().code).toBe("early_pay_closed");
    await setLimit(1_000_000);
    const byManager = await request();
    const byAdmin = await post(admin, path, body);
    expect(byAdmin.json().code).toBe("already_requested");
    const decide = (cookie: string, id: number) =>
      post(cookie, `early-pays/${id}/approve`, { ...body, ...APPROVAL });
    expect((await decide(manager, byManager.id)).statusCode).toBe(403);
    await posted(admin, `early-pays/${byManager.id}/reject`, { note: "ليس الآن" });
    const own = await posted<EarlyPay>(admin, path, body);
    expect((await decide(admin, own.id)).statusCode).toBe(403);
    expect((await post(w.cookies.mosulManager, path, body)).statusCode).toBe(404);
  });

  test("مجموع السقوف لا يتجاوز سقف الشركة، ولو وافق اثنان معاً", async () => {
    await setLimit(1_000_000);
    const second = w.shop2;
    await w.owner.query("update merchants set branch_id = $1 where id = $2", [w.basra.id, second]);
    const requests = [await request(600_000), await request(600_000, second)];
    const results = await Promise.all(
      requests.map(({ id, ceiling }) =>
        post(admin, `early-pays/${id}/approve`, { ...APPROVAL, ceiling }),
      ),
    );
    expect(results.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 422]);
    expect(await w.must(admin, "GET", "/api/early-pay-limit")).toMatchObject({ granted: 600_000 });
  });

  test("الاقتراح يعرض شروطه، ومخالفته تحتاج سبباً", async () => {
    expect((await pageOf()).suggestion.verdict).toBe("not_enough");
    const { id } = await request();
    const body = { ceiling: 1_000_000, note: null };
    expect((await post(admin, `early-pays/${id}/approve`, body)).statusCode).toBe(422);
    await w.owner.query("update merchants set created_at = now() - interval '91 days'");
    await setRule({ earlyPayDelivered: 2 });
    await deliver(2);
    expect((await pageOf()).suggestion).toMatchObject({ verdict: "suitable", ceiling: 6000 });
    expect((await post(admin, `early-pays/${id}/approve`, body)).statusCode).toBe(200);
  });

  test("الرجوع عنه يبلغ التاجر قبله بثلاثة أيام عمل، والمعتمد قبله يُدفع كما هو", async () => {
    const { id } = await grant();
    await deliver();
    const payout = await approve(await ask());
    const ended = await posted<EarlyPay>(manager, `early-pays/${id}/end`, { note: "تغيرت ظروفه" });
    expect(Date.parse(ended.endsAt ?? "") - Date.now()).toBeGreaterThan(2 * 86_400_000);
    await deliver();
    expect(await balance()).toMatchObject({ available: 45_000 });
    await w.owner.query("update early_pays set ends_at = now() where status = 'active'");
    expect(await balance()).toMatchObject({ available: 0, waiting: 45_000 });
    await fillBox();
    expect(await hand(payout)).toMatchObject({ status: "paid", amount: 45_000 });
  });

  test("كشف لم يُعتمد قبل الرجوع: يخرج منه ما لم يصل نقده", async () => {
    await grant();
    await deliver();
    const payout = await ask();
    await w.owner.query("update early_pays set ends_at = now() where status = 'active'");
    expect(await approve(payout)).toMatchObject({ status: "cancelled", lines: [] });
    expect(await balance()).toMatchObject({ reserved: 0, waiting: 45_000 });
  });
});

const setRule = (rules: object) =>
  w.must(admin, "PUT", "/api/work-rules", { branchId: null, rules, daysOff: null });
const current = async () => (await pageOf()).current;

describe("يتوقف وحده", () => {
  test("إيقاف حساب التاجر: باقي الكشف المعتمد يُدفع بكشف رقمه جديد", async () => {
    await grant();
    await deliver();
    await bringCash(48_000);
    await deliver();
    const old = await approve(await ask());
    expect(old.amount).toBe(90_000);
    await stopMerchant();
    expect(await current()).toMatchObject({ pauseReason: "merchant_stopped" });
    const { openPayoutId } = await balance();
    const fresh = await w.must<PayoutDetail>(cashier, "GET", `/api/payouts/${openPayoutId}`);
    expect(fresh).toMatchObject({ status: "approved", amount: 45_000, replacesId: old.id });
    expect(await w.must(cashier, "GET", `/api/payouts/${old.id}`)).toMatchObject({
      status: "cancelled",
    });
    expect(await hand(fresh)).toMatchObject({ status: "paid" });
  });

  test("ثلاثة إلغاءات بعد الدفع توقفه، وتصحيح خطأ المندوب لا يُحسب", async () => {
    await grant();
    const numbers = await deliver(4);
    await pay();
    const mistaken = numbers.pop() ?? "";
    await correct(manager, mistaken);
    await w.mustAct(w.cookies.courier, mistaken, "deliver");
    await bringCash(4 * 48_000);
    for (const number of numbers.slice(1)) await cancel(number);
    expect(await current()).toMatchObject({ pausedAt: null });
    await cancel(numbers[0] ?? "");
    expect(await current()).toMatchObject({ pauseReason: "cancellations" });
  });

  test("دين بقي أكثر من سبعة أيام يوقفه، والإدارة تعيده فلا يوقفه الدين نفسه", async () => {
    const { id } = await grant();
    await deliver(1, { codAmount: 0 });
    await cleanUp(w.db);
    expect(await current()).toMatchObject({ pausedAt: null });
    await w.owner.query("update merchant_debts set since = since - interval '8 days'");
    await w.owner.query(
      "update early_pays set starts_at = starts_at - interval '9 days', resumed_at = null",
    );
    await cleanUp(w.db);
    expect(await current()).toMatchObject({ pauseReason: "debt", actions: ["end"] });
    const { suggestion } = await pageOf();
    expect(suggestion.conditions.at(-1)).toMatchObject({ code: "debtDays", isMet: false });
    expect((await post(manager, `early-pays/${id}/resume`, APPROVAL)).statusCode).toBe(403);
    await posted(admin, `early-pays/${id}/resume`, APPROVAL);
    await cleanUp(w.db);
    expect(await current()).toMatchObject({ pausedAt: null });
  });

  test("سُدد الدين من مال وصل، فتُقفل مدته", async () => {
    await deliver(1, { codAmount: 0 });
    await cleanUp(w.db);
    await deliver();
    // عمولة الشحنتين من نقد واحدة
    await bringCash(46_000);
    await cleanUp(w.db);
    const { rows } = await w.owner.query(
      "select until from merchant_debts where merchant_id = $1",
      [shop],
    );
    expect(rows).toEqual([{ until: expect.any(Date) }]);
  });
});

async function stopMerchant(): Promise<void> {
  const {
    name,
    phone: number,
    branchId,
  } = await w.must<Merchant>(admin, "GET", `/api/merchants/${shop}`);
  const body = { name, phone: number, branchId, address: null, goodsType: null, allowOpen: false };
  await w.must(admin, "PATCH", `/api/merchants/${shop}`, {
    ...body,
    isActive: false,
    stopReason: "طلب صاحبه",
  });
}
