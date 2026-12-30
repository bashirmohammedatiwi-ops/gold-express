import type { Due, MerchantBalance, Payable, Payout, PayoutDetail } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";
import { rowsRead } from "../../../test/rows-read.ts";
import { actorOf, type Person } from "../../../test/world.ts";
import { cleanUp } from "../../cleanup.ts";
import { checksSince } from "../ledger-checks/checks.ts";
import { expectedOf, sumsOf } from "./balances.ts";
import { readyOf } from "./dues.ts";
import { countPayouts } from "./payout-list.ts";

let w: BranchWork;
let courier: Person;
let cashier: string;
let cashier2: string;
let regionManager: string;
let najafManager: string;
/** حسابه في البصرة فيُدفع له من صندوقها، ومتجره في النجف يرسل منه */
let shop: number;
let storeId: number;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  cashier = w.cookies.witness;
  cashier2 = await w.signIn(await w.addPerson("accountant", "branch", { branchId: w.basra.id }));
  regionManager = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  najafManager = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
  );
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("update branches set is_active = true");
  await openShop();
});
afterAll(() => w.close());

let phone = 7_803_000_000;
async function openShop(): Promise<void> {
  const admin = w.cookies.admin;
  const merchant = await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
    name: "أزياء البصرة",
    phone: `0${phone++}`,
    branchId: w.basra.id,
    address: null,
    goodsType: null,
    allowOpen: false,
  });
  shop = merchant.id;
  const store = await w.must<{ id: number }>(admin, "POST", `/api/merchants/${shop}/stores`, {
    name: "فرع النجف",
    branchId: w.najaf.id,
    address: null,
  });
  storeId = store.id;
}

const deliver = async (count: number, over: object = {}): Promise<string[]> => {
  const numbers: string[] = [];
  for (let i = 0; i < count; i++)
    numbers.push(await w.stored({ merchantId: shop, storeId, ...over }));
  // جولة جديدة في اليوم نفسه، كأنها يوم آخر
  await w.owner.query("delete from courier_days");
  await w.goOut(courier, ...numbers);
  for (const number of numbers) await w.mustAct(w.cookies.courier, number, "deliver");
  return numbers;
};
/** المندوب يسلّم نقد ما وصّله، فيصير جاهزاً */
const bringCash = async (shipments: number, value = 50_000) => {
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  const total = shipments * (value - 2000);
  await w.must(cashier, "POST", `/api/couriers/${courier.id}/cash-counts`, {
    notes: { "1000": total / 1000 },
  });
};
/** عشر شحنات صافي كل منها 45,000، وصل نقد ست منها */
const theExample = async () => {
  const arrived = await deliver(6);
  await bringCash(6);
  return { arrived, waiting: await deliver(4) };
};
const balance = (cookie = regionManager) =>
  w.must<MerchantBalance>(cookie, "GET", `/api/merchants/${shop}/balance`);
const ask = (cookie: string, amount: number | null = null, method = "at_branch") =>
  w.call(cookie, "POST", "/api/payouts", { merchantId: shop, amount, method });
const asked = async (cookie = cashier, amount: number | null = null, method = "at_branch") => {
  const res = await ask(cookie, amount, method);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<PayoutDetail>();
};
const step = (cookie: string, { id }: { id: number }, action: string, body?: object) =>
  w.call(cookie, "POST", `/api/payouts/${id}/${action}`, body);
const stepped = async (cookie: string, payout: Payout, action: string, body?: object) => {
  const res = await step(cookie, payout, action, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<PayoutDetail>();
};
const setRule = (key: string, value: number) =>
  w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    branchId: null,
    rules: { [key]: value },
    daysOff: null,
  });
const HAND = { receiverName: "علي حسن" };
const undo = (number: string) =>
  w.mustAct(w.cookies.manager, number, "cancel_delivery", { note: "سُجلت خطأ" });
const ledger = async (kind: string) =>
  Number(
    (await w.owner.query(`select sum(balance) as sum from accounts where kind = $1`, [kind]))
      .rows[0].sum ?? 0,
  );

describe("حساب التاجر", () => {
  test("كل دينار في خانة واحدة، كما في الجدول المتفق عليه", async () => {
    const { arrived } = await theExample();
    const at = (over: object) => ({
      waiting: 180_000,
      reserved: 0,
      available: 0,
      owes: 0,
      ...over,
    });
    expect(await balance()).toMatchObject(at({ due: 450_000, available: 270_000 }));
    const payout = await asked();
    expect(await balance()).toMatchObject(at({ due: 450_000, reserved: 270_000 }));
    expect((await ask(cashier)).json()).toMatchObject({ code: "payout_open" });
    await stepped(w.cookies.manager, payout, "approve");
    await stepped(cashier, payout, "hand-over", HAND);
    expect(await balance()).toMatchObject(at({ due: 180_000 }));
    await undo(arrived[0] ?? "");
    expect(await balance()).toMatchObject(at({ due: 135_000, owes: 45_000 }));
    // رصيد الدفتر هو مجموع الأسطر نفسها
    expect(await ledger("merchant_due")).toBe(-135_000);
  });

  test("الفحص الليلي يحسب التسليم الساري وحده عند الإلغاء بعد الدفع ثم إعادة التسليم", async () => {
    const [number = ""] = await deliver(1);
    await bringCash(1);
    const paid = await stepped(w.cookies.manager, await asked(), "approve");
    await stepped(cashier, paid, "hand-over", HAND);
    const check = async () => {
      const result = await w.db.asSystem((tx) => tx.execute(checksSince(new Date(0)).one_delivery));
      return result.rows.filter((row) => row.label === number);
    };
    expect(await check()).toEqual([]);
    await undo(number);
    expect(await check()).toEqual([]);
    await w.goOut(w.people.courier2, number);
    await w.mustAct(w.cookies.courier2, number, "deliver");
    expect(await check()).toEqual([]);
  });

  test("إلغاء تسليم مدفوع بعد طلب جديد يُخصم من الطلب بلا موافقة جديدة", async () => {
    const [paid = ""] = await deliver(1);
    await bringCash(1);
    const first = await asked();
    await stepped(w.cookies.manager, first, "approve");
    await stepped(cashier, first, "hand-over", HAND);
    await deliver(6);
    await bringCash(6);
    const payout = await stepped(w.cookies.manager, await asked(), "approve");
    expect(payout.amount).toBe(270_000);
    await undo(paid);
    const after = await stepped(cashier, payout, "hand-over", HAND);
    expect(after).toMatchObject({ amount: 225_000, lineCount: 7, status: "paid" });
    expect(await ledger("merchant_due")).toBe(0);
    expect(await balance()).toMatchObject({ due: 0, owes: 0 });
  });

  test("شحنة في دفعة لم تُدفع أُلغي تسليمها: تخرج منها، وإن كانت وحدها أُلغيت الدفعة", async () => {
    const [first = "", second = ""] = await deliver(2);
    await bringCash(2);
    const payout = await asked();
    await undo(first);
    const read = () => w.must<PayoutDetail>(cashier, "GET", `/api/payouts/${payout.id}`);
    expect(await read()).toMatchObject({ amount: 45_000, lineCount: 1, status: "reviewed" });
    await undo(second);
    expect(await read()).toMatchObject({ status: "cancelled", lines: [] });
    expect(await balance()).toMatchObject({ due: 0, openPayoutId: null });
  });

  test("من يعدّ نقد المندوب لا يرى ما ينتظره للتاجر ولا مبلغ شحنته، ويرى الجاهز", async () => {
    await theExample();
    expect(await balance(cashier)).toMatchObject({ due: null, waiting: null, available: 270_000 });
    const { items } = await w.must<{ items: PayoutDetail["lines"] }>(
      cashier,
      "GET",
      `/api/merchants/${shop}/dues?place=waiting`,
    );
    expect(items).toHaveLength(4);
    expect(items.every(({ cash, amount }) => cash === null && amount === null)).toBe(true);
  });

  test("ما لم يُسلَّم بعد متوقع، ولا يدخل في المستحق", async () => {
    await w.stored({ merchantId: shop, storeId });
    expect(await balance()).toMatchObject({ due: 0, expected: 45_000 });
  });

  test("حساب التاجر في فرع محاسبته وحده، ولا يراه فرع آخر ولا من لا صلاحية له", async () => {
    await theExample();
    const url = `/api/merchants/${shop}/balance`;
    expect((await w.call(najafManager, "GET", url)).statusCode).toBe(404);
    expect((await w.call(w.cookies.courier, "GET", url)).statusCode).toBe(403);
    expect((await ask(najafManager)).statusCode).toBe(404);
    const payout = await asked();
    expect((await w.call(najafManager, "GET", `/api/payouts/${payout.id}`)).statusCode).toBe(404);
    expect((await step(najafManager, payout, "approve")).statusCode).toBe(404);
  });
});

describe("طلب المبلغ", () => {
  test("الجزء يُجمع من الأقدم، والشحنة الأكبر مما بقي تُتخطى", async () => {
    await deliver(1);
    await deliver(1, { codAmount: 105_000 });
    await deliver(1);
    await bringCash(1, 201_000);
    const payout = await asked(cashier, 95_000);
    expect(payout).toMatchObject({ amount: 90_000, lineCount: 2 });
  });

  test("لا تناسبه أي شحنة: يظهر أقل مبلغ ممكن. والأقل من الحد الأدنى يُرفض", async () => {
    await deliver(1);
    await bringCash(1);
    expect((await ask(cashier, 30_000)).json().message).toContain("45,000");
    await setRule("payoutMinimum", 50000);
    expect((await ask(cashier)).json().code).toBe("below_minimum");
  });

  test("لا مال جاهز: لا دفعة", async () => {
    await deliver(1);
    expect((await ask(cashier)).json().code).toBe("nothing_ready");
  });

  test("ضغطتان معاً تُنشئان دفعة واحدة", async () => {
    await deliver(2);
    await bringCash(2);
    const codes = (await Promise.all([ask(cashier), ask(cashier2)])).map((r) => r.statusCode);
    expect(codes.sort()).toEqual([200, 409]);
  });

  test("قائمة من لهم مال جاهز، والأكثر أولاً", async () => {
    await deliver(2);
    await bringCash(2);
    const url = `/api/payable-merchants?branchId=${w.basra.id}`;
    expect(await w.must<Payable[]>(cashier, "GET", url)).toMatchObject([
      { merchantId: shop, available: 90_000, shipments: 2, openPayoutId: null },
    ]);
  });
});

describe("المراجعة والموافقة", () => {
  const ready = async () => {
    await deliver(2);
    await bringCash(2);
  };

  test("طلب سجله المدير يراجعه المحاسب، ولا يوافق عليه من سجله", async () => {
    await ready();
    const payout = await asked(w.cookies.manager);
    expect(payout.status).toBe("requested");
    expect((await step(w.cookies.manager, payout, "approve")).statusCode).toBe(403);
    const reviewed = await stepped(cashier, payout, "review");
    expect(reviewed.status).toBe("reviewed");
    expect((await step(w.cookies.manager, payout, "approve")).statusCode).toBe(403);
    expect((await step(cashier, payout, "approve")).statusCode).toBe(403);
    expect((await stepped(regionManager, payout, "approve")).status).toBe("approved");
  });

  test("لا يُدفع قبل الموافقة، ولا مرتين", async () => {
    await ready();
    const payout = await asked();
    expect((await step(cashier, payout, "hand-over", HAND)).statusCode).toBe(403);
    await stepped(w.cookies.manager, payout, "approve");
    const twice = await Promise.all([
      step(cashier, payout, "hand-over", HAND),
      step(cashier, payout, "hand-over", HAND),
    ]);
    expect(twice.map((r) => r.statusCode).sort()).toEqual([200, 403]);
    expect(await ledger("cash_box")).toBe(6000);
  });

  test("فوق حد الفرع: مدير الفرع ثم جهة أعلى، والمحاسب وحده لا يكفي", async () => {
    await ready();
    await setRule("payoutLimit", 50000);
    const payout = await asked();
    expect(payout.needsSecond).toBe(true);
    expect((await step(cashier2, payout, "approve")).statusCode).toBe(403);
    const first = await stepped(w.cookies.manager, payout, "approve");
    expect(first).toMatchObject({ status: "reviewed", actions: ["reject"] });
    expect(first.firstApprovedByName).not.toBeNull();
    expect((await step(w.cookies.manager, payout, "approve")).statusCode).toBe(403);
    expect((await stepped(regionManager, payout, "approve")).status).toBe("approved");
  });

  test("الرفض بسبب من القائمة، والإلغاء، يعيدان المبلغ متاحاً", async () => {
    await ready();
    const first = await asked();
    expect(
      (await step(w.cookies.manager, first, "reject", { refusal: "no_cash" })).statusCode,
    ).toBe(422);
    const refusal = { refusal: "wrong_lines", note: null };
    expect((await stepped(w.cookies.manager, first, "reject", refusal)).status).toBe("rejected");
    expect(await balance()).toMatchObject({ available: 90_000, reserved: 0 });
    const second = await asked();
    await stepped(cashier, second, "cancel", { note: "طلب التاجر تأجيلها" });
    expect(await balance()).toMatchObject({ available: 90_000, openPayoutId: null });
  });

  test("وافقنا عليها ولم يستلمها سبعة أيام: تُلغى وحدها", async () => {
    await ready();
    const payout = await asked();
    await stepped(w.cookies.manager, payout, "approve");
    await cleanUp(w.db);
    expect(await balance()).toMatchObject({ openPayoutId: payout.id });
    await w.owner.query("update payouts set approved_at = now() - interval '8 days'");
    await cleanUp(w.db);
    expect(await balance()).toMatchObject({ available: 90_000, openPayoutId: null });
  });
});

describe("خروج النقد", () => {
  const approved = async (method: string) => {
    await deliver(2);
    await bringCash(2);
    const payout = await asked(cashier, null, method);
    return stepped(w.cookies.manager, payout, "approve");
  };
  const box = () => ledger("cash_box");

  test("صندوق لا يكفي لا يدفع. كل محاسب من صندوقه", async () => {
    const payout = await approved("at_branch");
    expect((await step(cashier2, payout, "hand-over", HAND)).json().code).toBe("box_too_small");
    await stepped(cashier, payout, "hand-over", HAND);
    expect(await box()).toBe(6000);
  });

  test("دفعتان معاً من صندوق يكفي لواحدة: الثانية تُرفض بسببها", async () => {
    await deliver(1);
    await bringCash(1);
    const first = await stepped(w.cookies.manager, await asked(), "approve");
    await openShop();
    await deliver(1);
    await w.closeDay(courier);
    await w.must(cashier2, "POST", `/api/couriers/${courier.id}/cash-counts`, {
      notes: { "1000": 48 },
    });
    const second = await stepped(w.cookies.manager, await asked(), "approve");
    const sent = await Promise.all(
      [first, second].map((payout) => step(cashier, payout, "hand-over", HAND)),
    );
    expect(sent.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409]);
    const refused = sent.find(({ statusCode }) => statusCode === 409);
    expect(refused?.json().code).toBe("box_too_small");
  });

  test("المرسل يبقى بذمة حامله حتى يؤكده غير من أخرجه", async () => {
    const payout = await approved("sent");
    expect((await step(cashier, payout, "hand-over", HAND)).statusCode).toBe(403);
    const out = await stepped(cashier, payout, "send", { carrierId: courier.id });
    expect(out).toMatchObject({ status: "out", actions: ["bring_back"] });
    expect([await box(), await ledger("cash_in_transit")]).toEqual([6000, 90_000]);
    expect((await step(cashier, payout, "confirm", HAND)).statusCode).toBe(403);
    await stepped(w.cookies.manager, payout, "confirm", HAND);
    expect([await ledger("cash_in_transit"), await ledger("merchant_due")]).toEqual([0, 0]);
  });

  test("لم يجد التاجر: يعود النقد إلى الصندوق وتبقى الدفعة جاهزة", async () => {
    const payout = await approved("sent");
    await stepped(cashier, payout, "send", { carrierId: courier.id });
    const back = await stepped(cashier2, payout, "bring-back", { note: "المتجر مغلق" });
    expect(back).toMatchObject({ status: "approved", carrierName: null });
    expect([await box(), await ledger("cash_in_transit")]).toEqual([96_000, 0]);
  });

  test("إلغاء تسليم خرج نقده مع حامله: لا تتغير الدفعة، ويصير خصماً على التاجر", async () => {
    const [number = ""] = await deliver(2);
    await bringCash(2);
    const payout = await stepped(w.cookies.manager, await asked(cashier, null, "sent"), "approve");
    await stepped(cashier, payout, "send", { carrierId: courier.id });
    await undo(number);
    expect(await balance()).toMatchObject({ reserved: 90_000, owes: 45_000, due: 45_000 });
  });
});

test("رصيد من النظام القديم: متوقف حتى يُتفق عليه، ثم يُدفع مع الباقي ويظهر رقمه", async () => {
  await w.owner.query(
    `insert into merchant_dues (merchant_id, branch_id, kind, old_number, reason, amount, cash, cash_at, waits_for)
     values ($1, $2, 'opening', 'J-1', null, 30000, 35000, now(), 'merchant'),
            ($1, $2, 'opening', null, 'رصيد سابق', 20000, 0, now(), 'merchant')`,
    [shop, w.basra.id],
  );
  expect(await balance()).toMatchObject({ held: 50_000, available: 0 });
  await w.owner.query("update merchant_dues set waits_for = null where merchant_id = $1", [shop]);
  expect(await balance()).toMatchObject({ held: 0, available: 50_000 });
  const { items } = await w.must<{ items: Due[] }>(
    cashier,
    "GET",
    `/api/merchants/${shop}/dues?place=available`,
  );
  expect(items.map(({ number, note, amount }) => ({ number, note, amount }))).toEqual([
    { number: "", note: "رصيد سابق", amount: 20_000 },
    { number: "J-1", note: null, amount: 30_000 },
  ]);
});

test("رصيد التاجر يُقرأ من شحناته وحدها، مهما كثرت شحنات غيره", async () => {
  const OTHERS = 400;
  const [delivered] = await deliver(2);
  await w.stored({ merchantId: shop, storeId });
  const his = shop;
  await openShop();
  const values = [delivered, his, shop, OTHERS];
  await w.owner.query(
    `insert into shipments overriding system value
     select r.* from (select * from shipments where merchant_id = $2 and number <> $1 limit 1) s,
       generate_series(1, $4::int) n,
       jsonb_populate_record(null::shipments, to_jsonb(s) || jsonb_build_object('id', 1000000 + n, 'number', 'other' || n,
         'tracking_token', 'other' || n, 'merchant_id', $3::int, 'store_id', null,
         'status', 'at_warehouse', 'holder_user_id', null)) r`,
    values,
  );
  await w.owner.query(
    `insert into merchant_dues overriding system value
     select r.* from (select d.* from merchant_dues d join shipments s on s.id = d.shipment_id
         where s.number = $1 and s.merchant_id = $2) d,
       generate_series(1, $4::int) n,
       jsonb_populate_record(null::merchant_dues, to_jsonb(d) || jsonb_build_object('id', 1000000 + n,
         'shipment_id', 1000000 + n, 'merchant_id', $3::int)) r`,
    values,
  );
  await w.owner.query("analyze shipments, merchant_dues");

  const accountant = actorOf("accountant", courier.id, { branchId: w.basra.id });
  await w.db.asActor(accountant, async (tx) => {
    expect(await rowsRead(tx, "shipments", () => expectedOf(tx, his))).toBeLessThan(20);
    expect(await rowsRead(tx, "merchant_dues", () => sumsOf(tx, his))).toBeLessThan(20);
    expect(await rowsRead(tx, "merchant_dues", () => readyOf(tx, his))).toBeLessThan(20);
    expect(await rowsRead(tx, "merchant_dues", () => sumsOf(tx, shop))).toBeGreaterThan(OTHERS - 1);
  });
});

test("ما ينتظر من الدفعات يُعدّ من المفتوح وحده، ولو دُفع قبله الآلاف", async () => {
  await theExample();
  const { id } = await asked();
  await w.owner.query(
    `insert into payouts overriding system value
     select r.* from (select * from payouts where id = $1) p, generate_series(1, 300) n,
       jsonb_populate_record(null::payouts, to_jsonb(p) || jsonb_build_object('id', 1000000 + n,
         'status', 'paid', 'request_id', gen_random_uuid())) r`,
    [id],
  );
  await w.owner.query("analyze payouts");
  const accountant = actorOf("accountant", courier.id, { branchId: w.basra.id });
  await w.db.asActor(accountant, async (tx) => {
    const read = await rowsRead(tx, "payouts", async () => {
      const { review, approve, hand } = await countPayouts(tx, accountant, undefined);
      expect(review + approve + hand).toBe(1);
    });
    expect(read).toBeLessThan(10);
  });
});
