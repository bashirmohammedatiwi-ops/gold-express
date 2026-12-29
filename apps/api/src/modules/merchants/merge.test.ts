import type {
  MerchantBalance,
  MerchantFile,
  MerchantList,
  MergePreview,
  Payable,
  PayoutDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";
import { checkLedger } from "../ledger-checks/nightly.ts";

/** حساب كُتب مرتين: يُضم، وتبقى كشوفه القديمة كما هي، وما بقي له يخرج مع الباقي */

let w: BranchWork;
let admin: string;
let courier: Person;
let cashier: Person;
let cashierCookie: string;
let manager: string;
/** لكل اختبار تاجران جديدان: الضم لا رجعة فيه */
let into = 0;
let from = 0;
let phones = 0;
const HAND = { receiverName: "علي حسن" };

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  courier = w.people.courier;
  cashier = await w.addPerson("accountant", "branch", { branchId: w.najaf.id });
  cashierCookie = await w.signIn(cashier);
  manager = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }));
});
beforeEach(async () => {
  await resetMoney(w);
  await putInBox(w, cashier.id, w.najaf.id, 1_000_000);
  into = await open("مكتبة النهر");
  from = await open("مكتبه النهر");
});
afterAll(() => w.close());

const phoneOf = (n: number) => `0782500${String(n).padStart(4, "0")}`;
const open = async (name: string, branch = w.najaf) => {
  phones += 1;
  const body = { name, phone: phoneOf(phones), branchId: branch.id };
  const rest = { address: null, goodsType: null, allowOpen: false };
  return (await w.must<{ id: number }>(admin, "POST", "/api/merchants", { ...body, ...rest })).id;
};
const merge = (cookie = admin, fromId = from, intoId = into) =>
  w.call(cookie, "POST", `/api/merchants/${intoId}/merge`, { fromId, reason: "كُتب مرتين" });
const mustMerge = async () => {
  const res = await merge();
  expect(res.statusCode, res.body).toBe(200);
};
const preview = (cookie = admin) =>
  w.must<MergePreview>(cookie, "GET", `/api/merchants/${into}/merge?fromId=${from}`);
const file = (id: number) => w.must<MerchantFile>(admin, "GET", `/api/merchants/${id}`);
const found = async (q: string) =>
  (await w.must<MerchantList>(admin, "GET", `/api/merchants?${new URLSearchParams({ q })}`)).items;
const balance = (id: number) =>
  w.must<MerchantBalance>(admin, "GET", `/api/merchants/${id}/balance`);

/** يوصلها المندوب ويصل نقدها. صافي كل شحنة 45,000 */
const deliver = async (...numbers: string[]) => {
  await w.owner.query("delete from courier_days");
  await w.goOut(courier, ...numbers);
  for (const number of numbers) await w.mustAct(w.cookies.courier, number, "deliver");
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  await w.must(w.cookies.witness, "POST", `/api/couriers/${courier.id}/cash-counts`, {
    notes: { "1000": numbers.length * 48 },
  });
  return numbers;
};
const ask = (merchantId: number) =>
  w.call(cashierCookie, "POST", "/api/payouts", { merchantId, amount: null, method: "at_branch" });
const pay = async (merchantId: number) => {
  const res = await ask(merchantId);
  expect(res.statusCode, res.body).toBe(200);
  const { id } = res.json<PayoutDetail>();
  await w.must(manager, "POST", `/api/payouts/${id}/approve`);
  await w.must(cashierCookie, "POST", `/api/payouts/${id}/hand-over`, HAND);
  return w.must<PayoutDetail>(cashierCookie, "GET", `/api/payouts/${id}`);
};
const expectClean = async () => {
  const results = await w.db.asSystem((tx) => checkLedger(tx, "2026-01-01"));
  const failed = results.filter(({ failures }) => failures > 0).map(({ code }) => code);
  expect(failed.filter((code) => code !== "account_moves")).toEqual([]);
};

test("البحث بالرقمين يجد الباقي، والمكرر يُغلق ولا يُعدّل ولا يعود", async () => {
  const [kept, twin] = [await file(into), await file(from)];
  await mustMerge();
  for (const q of [kept.phone, twin.phone, twin.name]) {
    expect(await found(q)).toMatchObject([
      { id: into, merged: [{ id: from, name: twin.name, phone: twin.phone }] },
    ]);
  }
  expect(await file(from)).toMatchObject({
    ...{ isActive: false, stopReason: `ضُم إلى ${kept.name}` },
    mergedInto: { id: into, name: kept.name },
  });
  const again = await w.call(admin, "PATCH", `/api/merchants/${from}`, { isActive: true });
  expect(again.json().code).toBe("merged");
  await expect(w.create({ merchantId: from })).rejects.toThrow("متوقف");
  const { rows } = await w.owner.query(
    "select entity_id, after from audit_log where action = 'merchant.merged' order by id desc limit 1",
  );
  expect(rows[0]).toMatchObject({
    entity_id: String(from),
    after: { into: kept.name, phone: twin.phone, note: "كُتب مرتين" },
  });
});

test("دفعته القديمة كما كانت، وما لم يُدفع وما يُسلَّم بعد الضم يخرج مع الباقي", async () => {
  await deliver(await w.stored({ merchantId: from }));
  const old = await pay(from);
  await deliver(await w.stored({ merchantId: from }), await w.stored({ merchantId: into }));
  const onTheWay = await w.stored({ merchantId: from });
  expect(await preview()).toMatchObject({ open: 1, unpaid: 45_000, blocked: null, stores: [] });

  await mustMerge();
  await deliver(onTheWay);
  expect(await w.must<PayoutDetail>(cashierCookie, "GET", `/api/payouts/${old.id}`)).toEqual(old);
  expect((await ask(from)).json().code).toBe("paid_to_partner");
  const payable = await w.must<Payable[]>(
    cashierCookie,
    "GET",
    `/api/payable-merchants?branchId=${w.najaf.id}`,
  );
  expect(payable).toMatchObject([{ merchantId: into, available: 135_000, shipments: 3 }]);
  expect(await pay(into)).toMatchObject({ amount: 135_000, lineCount: 3 });
  expect(await balance(from)).toMatchObject({ due: 0 });
  expect(await balance(into)).toMatchObject({ due: 0 });
  const split = await w.call(admin, "POST", `/api/merchants/${from}/pay-directly`, {
    note: "يريد ماله وحده",
  });
  expect(split.json().code).toBe("merged");
  await expectClean();
});

test("ما على المكرر يُخصم من دفعة الباقي المفتوحة", async () => {
  await deliver(await w.stored({ merchantId: into }));
  const open = (await ask(into)).json<PayoutDetail>();
  const back = await w.stored({ merchantId: from }, w.najaf);
  await w.owner.query("update shipments set direction = 'return' where number = $1", [back]);
  await w.must(admin, "PUT", "/api/work-rules", {
    ...{ branchId: null, rules: { returnFee: 1000 }, daysOff: null },
  });
  await w.returnToMerchant(w.cookies.najafStore, back, w.najaf);
  expect(await balance(from)).toMatchObject({ owes: 1000 });
  await mustMerge();
  expect(await w.must<PayoutDetail>(cashierCookie, "GET", `/api/payouts/${open.id}`)).toMatchObject(
    { amount: 44_000, lineCount: 2 },
  );
});

test("لكل مكان متجر باسمه إذا كان لأحدهما متاجر", async () => {
  await w.must(admin, "POST", `/api/merchants/${from}/stores`, {
    ...{ name: "فرع الكوفة", branchId: w.najaf.id, address: null },
  });
  expect((await preview()).stores).toEqual(["مكتبة النهر", "فرع الكوفة"]);
  await mustMerge();
  const { stores } = await file(into);
  expect(stores.map(({ name }) => name).sort()).toEqual(["فرع الكوفة", "مكتبة النهر"]);
});

test("لا يُضم: فرع آخر، أو دفعة مفتوحة، أو ضُم من قبل، أو الحساب نفسه", async () => {
  const blocked = async (fromId: number, text: string) => {
    const res = await merge(admin, fromId);
    expect(res.json()).toMatchObject({ code: "cannot_merge" });
    expect(res.json().message).toContain(text);
  };
  await blocked(into, "نفسه");
  await blocked(await open("مكتبة البصرة", w.basra), "فرعين");
  await deliver(await w.stored({ merchantId: from }));
  const payout = (await ask(from)).json<PayoutDetail>();
  await blocked(from, "دفعة");
  expect((await preview()).blocked).toContain("دفعة");
  await w.must(cashierCookie, "POST", `/api/payouts/${payout.id}/cancel`, { note: "سنضم الحساب" });
  await mustMerge();
  await blocked(from, "من قبل");
});

test("الإدارة العامة وحدها، واثنان في لحظة واحدة: ضم واحد", async () => {
  expect((await merge(manager)).statusCode).toBe(403);
  // رقم لا وجود له: كان قفل ماله ينتظر إلى ما لا نهاية
  expect((await merge(admin, from, 999_999)).statusCode).toBe(404);
  expect((await merge(admin, 999_999)).statusCode).toBe(404);
  expect((await merge(cashierCookie)).statusCode).toBe(403);
  const both = await Promise.all([merge(), merge(admin, into, from)]);
  expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
});
