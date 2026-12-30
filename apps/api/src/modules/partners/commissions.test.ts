/** نصيب الشريك من أجرة شحنات تجاره: اتفاقه، وما يكتبه كل تسليم، وما يسحبه إلغاؤه */
import {
  type ApiMerchant,
  type AuditEntry,
  type MerchantBalance,
  type OwnDueList,
  PARTNER_LIMITS,
  type PartnerCommissions,
  type PayoutDetail,
  type ProfitReport,
  type WaitingCommission,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import { giveTo, startCarrier } from "../../../test/carrier.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

let a: ApiWorld;
let partner: number;
let shop: number;
let shopStore: number;
let cashier: Person;
let cashierCookie: string;
let manager: string;
/** موظف ثانٍ في الإدارة العامة، لأن الموافقة لغير من أعدّ */
let second: string;

beforeAll(async () => {
  a = await createApiWorld();
  const key = (await a.newKey()).secret;
  const { rows } = await a.b.owner.query(
    "select merchant_id as id from merchant_members where phone = '07801111111'",
  );
  partner = rows[0].id;
  const najaf = { branchId: a.b.najaf.id };
  cashier = await a.b.addPerson("accountant", "branch", najaf);
  cashierCookie = await a.b.signIn(cashier);
  manager = await a.b.signIn(await a.b.addPerson("branch_manager", "branch", najaf));
  second = await a.b.signIn(await a.b.addPerson("hq_admin", "company"));
  await a.b.must(a.b.cookies.admin, "PUT", `/api/merchants/${partner}/partner`, {
    ...{ pays: "merchant", requestsPerMinute: PARTNER_LIMITS.requestsPerMinute, isActive: true },
  });
  const made = await a.call<ApiMerchant>(
    "POST",
    "merchants",
    { reference: "S-1", name: "متجر الشريك", phone: "07824000011", province: "النجف" },
    key,
  );
  shop = Number(made.body.id);
  const stores = await a.b.owner.query("select id from stores where merchant_id = $1", [shop]);
  shopStore = stores.rows[0].id;
});
beforeEach(async () => {
  await resetMoney(a.b);
  await a.b.owner.query("delete from partner_commissions");
});
afterAll(() => a.b.close());

const path = (rest = "commissions") => `/api/merchants/${partner}/partner/${rest}`;
const propose = (terms: object = {}, cookie = a.b.cookies.admin) =>
  a.b.call(cookie, "POST", path(), {
    ...{ way: "per_delivery", value: 1000, startsAt: null, reason: "اتفاق مكتوب" },
    ...terms,
  });
const list = (cookie = a.b.cookies.admin) => a.b.must<PartnerCommissions>(cookie, "GET", path());
const decide = async (body: object = { approve: true, note: null }, cookie = second) => {
  const [newest] = (await list()).items;
  return a.b.call(cookie, "POST", path(`commissions/${newest?.id}/decision`), body);
};
const agree = async (terms: object = {}) => {
  expect((await propose(terms)).statusCode).toBe(200);
  const res = await decide();
  expect(res.statusCode, res.body).toBe(200);
};
const order = (merchantId = shop, storeId = shopStore) => a.b.stored({ merchantId, storeId });
const deliver = async (...numbers: string[]) => {
  await a.b.goOut(a.b.people.courier, ...numbers);
  for (const number of numbers) await a.b.mustAct(a.b.cookies.courier, number, "deliver");
};
/** يصل النقد كله. لكل شحنة 50,000 وعمولة المندوب 2,000 */
const count = async (shipments: number) => {
  expect((await a.b.closeDay(a.b.people.courier)).statusCode).toBe(200);
  const counted = await a.b.must<{ closedAt: string | null; shipments: number }>(
    a.b.cookies.witness,
    "POST",
    `/api/couriers/${a.b.people.courier.id}/cash-counts`,
    { notes: { "1000": shipments * 48 } },
  );
  expect(counted).toMatchObject({ shipments, closedAt: expect.any(String) });
};
const balance = (merchantId = partner) =>
  a.b.must<MerchantBalance>(a.b.cookies.admin, "GET", `/api/merchants/${merchantId}/balance`);
const share = async () => (await balances(a.b)).partner_expense ?? 0;
const ledgerFailures = async () =>
  (await a.b.db.asSystem((tx) => checkLedger(tx, "2099-01-01")))
    .filter(({ failures }) => failures > 0)
    .map(({ code }) => code);

describe("الاتفاق", () => {
  test("للإدارة العامة وحدها، ويوافق غير من أعدّه، ومرة واحدة", async () => {
    expect((await propose({}, manager)).statusCode).toBe(403);
    expect((await propose()).statusCode).toBe(200);
    expect((await propose({ value: 500 })).statusCode).toBe(409);
    const own = await decide(undefined, a.b.cookies.admin);
    expect(own.statusCode).toBe(403);
    const waiting = (cookie: string) =>
      a.b.must<WaitingCommission[]>(cookie, "GET", "/api/partner-commissions/waiting");
    expect(await waiting(a.b.cookies.admin)).toMatchObject([{ partnerId: partner, isMine: true }]);
    expect(await waiting(second)).toMatchObject([{ partnerId: partner, isMine: false }]);
    expect((await a.b.call(manager, "GET", "/api/partner-commissions/waiting")).statusCode).toBe(
      403,
    );
    // ضغطتان معاً على الموافقة
    const both = await Promise.all([decide(), decide()]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
    expect(await waiting(second)).toEqual([]);
    // مدير فرع الشريك يراها ولا يغيّرها
    expect((await list(manager)).items).toMatchObject([
      { state: "active", value: 1000, isMine: false },
    ]);
    const { items } = await a.b.must<{ items: AuditEntry[] }>(
      a.b.cookies.admin,
      "GET",
      "/api/audit",
    );
    expect(items.map(({ action }) => action)).toEqual(
      expect.arrayContaining(["partner.commission_proposed", "partner.commission_approved"]),
    );
  });

  test("لا تبدأ في الماضي، ولا تزيد النسبة على مئة، ولا تُرفض بلا سبب", async () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    expect((await propose({ startsAt: yesterday })).json().fields).toHaveProperty("startsAt");
    expect((await propose({ way: "percent", value: 101 })).statusCode).toBe(422);
    await propose();
    expect((await decide({ approve: false, note: null })).json().fields).toHaveProperty("note");
    // ومن أعدّها يسحبها
    const withdrawn = await decide({ approve: false, note: "كتبتها خطأ" }, a.b.cookies.admin);
    expect(withdrawn.statusCode).toBe(200);
    expect((await list()).items).toMatchObject([{ state: "refused" }]);
  });

  test("الجديدة تنهي السارية لحظة تبدأ، والإنهاء يوقف ما سيبدأ أيضاً", async () => {
    await agree();
    const later = new Date(Date.now() + 5 * 86_400_000).toISOString();
    await agree({ way: "percent", value: 10, startsAt: later });
    expect((await list()).items).toMatchObject([
      { state: "upcoming", startsAt: later },
      { state: "active", endsAt: later },
    ]);
    const end = () =>
      a.b.call(a.b.cookies.admin, "POST", path("commission-end"), { note: "انتهى" });
    expect((await end()).statusCode).toBe(200);
    expect((await list()).items.map(({ state }) => state)).toEqual(["ended", "ended"]);
    expect((await end()).json().code).toBe("already_ended");
  });

  test("لا عمولة لتاجر ليس شريكاً", async () => {
    const res = await a.b.call(
      a.b.cookies.admin,
      "POST",
      `/api/merchants/${shop}/partner/commissions`,
      { way: "percent", value: 10, startsAt: null, reason: "تجربة" },
    );
    expect(res.json().code).toBe("not_a_partner");
  });
});

describe("ما يكتبه كل تسليم", () => {
  test("نصيبه من أجرتنا لا من مال التاجر، ويجهز مع نقد الشحنة", async () => {
    const before = await order();
    await agree();
    const after = await order();
    const own = await a.b.stored({ merchantId: partner, storeId: null });
    await deliver(before, after, own);
    // ما أُنشئ قبل الاتفاق، وشحنات الشريك نفسه، لا نصيب فيها
    expect(await share()).toBe(1000);
    expect(await balance()).toMatchObject({ waiting: 46_000, available: 0 });
    expect(await balance(shop)).toMatchObject({ waiting: 90_000 });
    await count(3);
    expect(await balance()).toMatchObject({ waiting: 0, available: 46_000 });
    expect(await ledgerFailures()).toEqual([]);

    // التاجر لا يرى نصيب شريكه، والشريك يراه في كشفه
    const his = await (await a.app.join("07824000011")).must<OwnDueList>("GET", "dues");
    expect(his.items.map(({ kind }) => kind)).toEqual(["delivery", "delivery"]);
    const mine = await a.owner.must<OwnDueList>("GET", "dues");
    expect(mine.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "partner_commission", number: after, amount: 1000 }),
      ]),
    );
    expect((await list()).months).toMatchObject([{ shipments: 1, amount: 1000 }]);
    const report = await a.b.must<ProfitReport>(
      a.b.cookies.admin,
      "GET",
      "/api/reports/profits?from=today&to=today",
    );
    // ثلاث أجور 15,000، ناقص عمولات المندوب 6,000 ونصيب الشريك
    expect(report.total).toMatchObject({ fees: 15_000, couriers: 6000, partners: 1000 });
    expect(report.total.profit).toBe(8000);
  });

  test("النسبة من أجرة الشحنة، والمبلغ لا يزيد عليها", async () => {
    await agree({ way: "percent", value: 7 });
    await deliver(await order());
    expect(await share()).toBe(350);
    await agree({ value: 9000 });
    await deliver(await order());
    expect(await share()).toBe(5350);
  });

  test("شحنة أُنشئت وهو من تجاره تبقى له ولو خرج قبل تسليمها. وما بعدها ليس له", async () => {
    await agree();
    const during = await order();
    await a.b.owner.query("update partner_links set status = 'ended', decided_at = now()");
    const later = await order();
    await deliver(during, later);
    expect(await share()).toBe(1000);
    await a.b.owner.query("update partner_links set status = 'active', decided_at = active_from");
  });

  test("سلّمتها شركة توصيل: يجهز نصيبه مع تسويتها، ويُسحب إذا صُححت", async () => {
    const carrier = await startCarrier(a.b, "manual");
    const desk = await a.b.signIn(await a.b.addPerson("accountant", "company"));
    await agree();
    const [one, two] = [await order(), await order()];
    await giveTo(a.b, carrier, one, two);
    const say = (number: string, meaning: string) =>
      a.b.must(a.b.cookies.manager, "POST", `/api/carriers/${carrier}/results`, {
        ...{ requestId: crypto.randomUUID(), number, meaning, reason: null },
        ...{ postponedTo: null, amount: null, note: null },
      });
    await say(one, "delivered");
    await say(two, "delivered");
    expect(await balance()).toMatchObject({ waiting: 2000, available: 0 });
    await a.b.mustAct(a.b.cookies.manager, two, "correct_delivery", { note: "أخطأت الشركة" });
    expect(await share()).toBe(1000);
    const { net } = await a.b.must<{ net: number }>(desk, "GET", `/api/carriers/${carrier}`);
    const settled = await a.b.call(desk, "POST", `/api/carriers/${carrier}/settle`, {
      ...{ way: "cash", reference: null, net },
    });
    expect(settled.statusCode, settled.body).toBe(200);
    expect(await balance()).toMatchObject({ waiting: 0, available: 1000 });
    expect(await ledgerFailures()).toEqual([]);
  });
});

describe("تسليم أُلغي", () => {
  const cancel = (number: string) =>
    a.b.mustAct(a.b.cookies.manager, number, "cancel_delivery", { note: "سُجلت خطأ" });
  const pay = () =>
    a.b.call(cashierCookie, "POST", "/api/payouts", {
      ...{ merchantId: partner, amount: null, method: "at_branch" },
    });

  test("قبل الدفع يُلغى نصيبه وتنقص دفعته المفتوحة", async () => {
    await agree();
    const [first = "", other = ""] = [await order(), await order()];
    await deliver(first, other, await a.b.stored({ merchantId: partner, storeId: null }));
    // صُححت قبل أن يُعدّ نقدها، ثم سُلّمت من جديد: نصيب واحد
    await a.b.mustAct(a.b.cookies.manager, first, "correct_delivery", { note: "ضغط بالخطأ" });
    expect(await share()).toBe(1000);
    await a.b.mustAct(a.b.cookies.courier, first, "deliver");
    expect(await share()).toBe(2000);
    await count(3);
    const payout = (await pay()).json<PayoutDetail>();
    expect(payout).toMatchObject({ amount: 47_000, lineCount: 3 });
    await cancel(first);
    const now = await a.b.must<PayoutDetail>(cashierCookie, "GET", `/api/payouts/${payout.id}`);
    expect(now).toMatchObject({ amount: 46_000, lineCount: 2 });
    expect(await share()).toBe(1000);
    expect((await list()).months).toMatchObject([{ shipments: 1, amount: 1000 }]);
    expect(await ledgerFailures()).toEqual([]);
  });

  test("بعد أن استلمه يصير خصماً عليه، وتاجره لا يتأثر", async () => {
    await putInBox(a.b, cashier.id, a.b.najaf.id, 100_000);
    await agree();
    const number = await order();
    await deliver(number, await a.b.stored({ merchantId: partner, storeId: null }));
    await count(2);
    const payout = (await pay()).json<PayoutDetail>();
    await a.b.must(manager, "POST", `/api/payouts/${payout.id}/approve`);
    await a.b.must(cashierCookie, "POST", `/api/payouts/${payout.id}/hand-over`, {
      receiverName: "علي حسن",
    });
    await cancel(number);
    expect(await balance()).toMatchObject({ owes: 1000, available: 0 });
    expect(await balance(shop)).toMatchObject({ due: 0 });
    expect(await share()).toBe(0);
    expect((await list()).months).toMatchObject([{ shipments: 0, amount: 0 }]);
  });
});
