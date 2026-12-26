import {
  type ApiMerchant,
  type ApiStatementLines,
  type BranchAlert,
  type KeyList,
  type MerchantBalance,
  type MerchantPartner,
  type NewKey,
  type OwnDueList,
  type OwnMoney,
  PARTNER_LIMITS,
  type PartnerLink,
  type Payable,
  type PayoutDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import { putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let a: ApiWorld;
let key: string;
let partner: number;
let [first, second] = [0, 0];
let cashier: Person;
let cashierCookie: string;
let manager: string;
const HAND = { receiverName: "علي حسن" };

beforeAll(async () => {
  a = await createApiWorld();
  key = (await a.newKey()).secret;
  const { rows } = await a.b.owner.query(
    "select merchant_id as id from merchant_members where phone = '07801111111'",
  );
  partner = rows[0].id;
  const najaf = { branchId: a.b.najaf.id };
  cashier = await a.b.addPerson("accountant", "branch", najaf);
  cashierCookie = await a.b.signIn(cashier);
  manager = await a.b.signIn(await a.b.addPerson("branch_manager", "branch", najaf));
  await save();
  first = await open("SHOP-1", "07824000001");
  second = await open("SHOP-2", "07824000002");
});
beforeEach(async () => {
  await resetMoney(a.b);
  // المندوب يوصل من البصرة، والشريك يُدفع له من صندوق فرعه في النجف
  await putInBox(a.b, cashier.id, a.b.najaf.id, 1_000_000);
});
afterAll(() => a.b.close());

const save = (over: object = {}) =>
  a.b.must<MerchantPartner>(a.b.cookies.admin, "PUT", `/api/merchants/${partner}/partner`, {
    ...{ pays: "partner", requestsPerMinute: PARTNER_LIMITS.requestsPerMinute, isActive: true },
    ...over,
  });
const open = async (reference: string, phone: string): Promise<number> => {
  const body = { reference, name: `متجر ${reference}`, phone, province: "النجف", address: null };
  const made = await a.call<ApiMerchant>("POST", "merchants", body, key);
  expect(made.status).toBe(201);
  return Number(made.body.id);
};
/** يوصلها المندوب ويصل نقدها. صافي كل شحنة 45,000 */
const deliver = async (...merchants: number[]): Promise<string[]> => {
  const numbers: string[] = [];
  for (const merchantId of merchants) {
    const { rows } = await a.b.owner.query("select id from stores where merchant_id = $1", [
      merchantId,
    ]);
    numbers.push(await a.b.stored({ merchantId, storeId: rows[0]?.id ?? null }));
  }
  await a.b.goOut(a.b.people.courier, ...numbers);
  for (const number of numbers) await a.b.mustAct(a.b.cookies.courier, number, "deliver");
  expect((await a.b.closeDay(a.b.people.courier)).statusCode).toBe(200);
  await a.b.must(
    a.b.cookies.witness,
    "POST",
    `/api/couriers/${a.b.people.courier.id}/cash-counts`,
    { notes: { "1000": numbers.length * 48 } },
  );
  return numbers;
};
const ask = (merchantId: number) =>
  a.b.call(cashierCookie, "POST", "/api/payouts", {
    ...{ merchantId, amount: null, method: "at_branch" },
  });
const step = (cookie: string, id: number, action: string, body?: object) =>
  a.b.must<PayoutDetail>(cookie, "POST", `/api/payouts/${id}/${action}`, body);
const balance = (merchantId: number) =>
  a.b.must<MerchantBalance>(a.b.cookies.admin, "GET", `/api/merchants/${merchantId}/balance`);
const owedInLedger = async () => {
  const { rows } = await a.b.owner.query(
    `select merchant_id as id, -balance::int as owed from accounts
      where kind = 'merchant_due' and merchant_id = any ($1) and balance <> 0`,
    [[partner, first, second]],
  );
  return Object.fromEntries(rows.map(({ id, owed }) => [id, Math.abs(owed)]));
};

describe("مال تجار الشريك مجمعاً", () => {
  test("كشف واحد باسم الشريك فيه شحنات تجاره وشحناته، ودفتر كل تاجر يُقفل وحده", async () => {
    await deliver(first, first, second, partner);
    expect(await owedInLedger()).toEqual({ [first]: 90_000, [second]: 45_000, [partner]: 45_000 });
    const payable = await a.b.must<Payable[]>(
      cashierCookie,
      "GET",
      `/api/payable-merchants?branchId=${a.b.najaf.id}`,
    );
    expect(payable).toMatchObject([{ merchantId: partner, available: 180_000, shipments: 4 }]);
    expect((await ask(first)).json()).toMatchObject({ code: "paid_to_partner" });

    const res = await ask(partner);
    expect(res.statusCode, res.body).toBe(200);
    const payout = res.json<PayoutDetail>();
    expect(payout).toMatchObject({ amount: 180_000, lineCount: 4 });
    expect(payout.lines.map(({ merchantName }) => merchantName)).toEqual([
      ...["متجر SHOP-1", "متجر SHOP-1", "متجر SHOP-2", null],
    ]);
    await step(manager, payout.id, "approve");
    await step(cashierCookie, payout.id, "hand-over", HAND);
    expect(await owedInLedger()).toEqual({});
    expect(await balance(first)).toMatchObject({ due: 0, payeeName: expect.any(String) });
  });

  test("خصم ظهر على تاجر ينقص الكشف المفتوح", async () => {
    const [number = ""] = await deliver(first, second);
    const payout = (await ask(partner)).json<PayoutDetail>();
    await a.b.mustAct(a.b.cookies.manager, number, "cancel_delivery", { note: "سُجلت خطأ" });
    const now = await a.b.must<PayoutDetail>(cashierCookie, "GET", `/api/payouts/${payout.id}`);
    expect(now).toMatchObject({ amount: 45_000, lineCount: 1, status: "reviewed" });
  });

  test("التاجر يرى حسابه ولا يطلبه، والشريك يرى لمن كل شحنة", async () => {
    await deliver(first, second);
    const owner = await a.app.join("07824000001");
    const his = await owner.must<OwnMoney>("GET", "money");
    expect(his).toMatchObject({ available: 45_000, payeeName: expect.any(String) });
    const requestId = crypto.randomUUID();
    const wanted = { requestId, amount: null, method: "at_branch" };
    const refused = await owner.call("POST", "payouts", wanted);
    expect(refused.json()).toMatchObject({ code: "paid_to_partner" });

    expect(await a.owner.must<OwnMoney>("GET", "money")).toMatchObject({
      ...{ available: 90_000, payeeName: null },
    });
    const { items } = await a.owner.must<OwnDueList>("GET", "dues");
    expect(items.map(({ merchantName }) => merchantName)).toEqual(["متجر SHOP-2", "متجر SHOP-1"]);
    // ونظامه يوزع الكشف على تجاره
    const payout = (await ask(partner)).json<PayoutDetail>();
    const path = `statements/${payout.id}/lines`;
    const books = (await a.newKey({ work: "accounts" })).secret;
    const lines = await a.call<ApiStatementLines>("GET", path, undefined, books);
    expect(lines.body.items).toMatchObject([{ merchant_id: second }, { merchant_id: first }]);
  });

  test("الإدارة تعيد لتاجر ماله مباشرة، ما لم يُدفع وما يأتي. ولا وللشريك كشف مفتوح", async () => {
    await deliver(first, second);
    const payout = (await ask(partner)).json<PayoutDetail>();
    const note = "انتهى اتفاقنا مع الشريك";
    const split = () =>
      a.b.call(a.b.cookies.admin, "POST", `/api/merchants/${first}/pay-directly`, { note });
    expect((await split()).json()).toMatchObject({ code: "payout_open" });
    await step(cashierCookie, payout.id, "cancel", { note: "نفصل تاجراً" });
    expect((await split()).statusCode).toBe(200);
    expect(await balance(first)).toMatchObject({ available: 45_000, payeeName: null });
    expect(await balance(partner)).toMatchObject({ available: 45_000 });
    expect((await ask(first)).json()).toMatchObject({ amount: 45_000 });
    const { items } = await a.b.must<{ items: PartnerLink[] }>(
      a.b.cookies.admin,
      "GET",
      `/api/merchants/${partner}/partner/merchants`,
    );
    expect(items.map(({ name, isPaidToPartner }) => [name, isPaidToPartner])).toEqual([
      ["متجر SHOP-2", true],
      ["متجر SHOP-1", false],
    ]);
  });
});

describe("تاجر يخرج من شريك يستلم ماله", () => {
  test("يعرف أن ماله ما زال للشريك، وفرعه يُنبَّه حتى تفصله الإدارة", async () => {
    const third = await open("SHOP-3", "07824000003");
    const owner = await a.app.join("07824000003");
    const { keys } = await owner.must<KeyList>("GET", "keys");
    expect(keys).toMatchObject([{ isPartner: true, takesMoney: true }]);
    const left = async () => {
      const path = `/api/branch-alerts?branchId=${a.b.najaf.id}`;
      const alerts = await a.b.must<BranchAlert[]>(manager, "GET", path);
      return alerts.find(({ kind }) => kind === "left_partners")?.first ?? [];
    };
    expect(await left()).toEqual([]);
    await owner.must("POST", `keys/${keys[0]?.id}/stop`);
    expect(await left()).toEqual([{ id: String(third), label: "متجر SHOP-3" }]);
    await a.b.must(a.b.cookies.admin, "POST", `/api/merchants/${third}/pay-directly`, {
      note: "خرج من الشريك",
    });
    expect(await left()).toEqual([]);
  });

  test("حسابهم مع حساب الشريك: ينتقلون معه، ولا ينتقل أحدهم وحده", async () => {
    await deliver(second);
    const move = (id: number, branchId: number) =>
      a.b.call(a.b.cookies.admin, "PATCH", `/api/merchants/${id}`, { branchId });
    expect((await move(second, a.b.basra.id)).statusCode).toBe(422);
    const res = await move(partner, a.b.basra.id);
    expect(res.statusCode, res.body).toBe(200);
    const payable = await a.b.must<Payable[]>(
      a.b.cookies.admin,
      "GET",
      `/api/payable-merchants?branchId=${a.b.basra.id}`,
    );
    expect(payable).toMatchObject([{ merchantId: partner, available: 45_000 }]);
    expect((await move(partner, a.b.najaf.id)).statusCode).toBe(200);
  });
});

describe("إعداد الشريك", () => {
  test("للإدارة العامة وحدها، والمتوقف لا يعمل نظامه باسم تجاره", async () => {
    const path = `/api/merchants/${partner}/partner`;
    const body = { pays: "merchant", requestsPerMinute: 600, isActive: true };
    expect((await a.b.call(a.b.cookies.manager, "PUT", path, body)).statusCode).toBe(403);
    expect(await save({ isActive: false })).toMatchObject({
      partner: { isActive: false, merchants: 2 },
    });
    expect((await a.call("GET", "merchants", undefined, key)).status).toBe(403);
    expect(await save()).toMatchObject({ partner: { isActive: true, waiting: 0 } });
    expect((await a.call("GET", "merchants", undefined, key)).status).toBe(200);
  });

  test("حدّ طلباته من اتفاقه لا حدّ التاجر", async () => {
    await save({ requestsPerMinute: 2 });
    const { secret } = await a.newKey().then((made: NewKey) => made);
    await a.b.owner.query("delete from rate_counters");
    const call = () =>
      a.b.app.inject({
        ...{ method: "GET", url: "/v1/account", headers: { authorization: `Bearer ${secret}` } },
      });
    const codes = [];
    for (let i = 0; i < 3; i++) codes.push((await call()).statusCode);
    expect(codes).toEqual([200, 200, 429]);
    await save();
  });

  test("حساب فتحه شريك لا يصير شريكاً", async () => {
    const body = { pays: "merchant", requestsPerMinute: 600, isActive: true };
    const res = await a.b.call(a.b.cookies.admin, "PUT", `/api/merchants/${second}/partner`, body);
    expect(res.json()).toMatchObject({ code: "partner_of_partner" });
  });
});
