/** جواب «أين مالها؟» في صفحة الشحنة: المكان، وعلى من الدور، والمستندات التي يفتحها من يقرأ */
import { moneyTurn, type Payout, type Shipment, type UserList } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { countCash, deliverBy, resetMoney } from "../../../test/money.ts";

let w: BranchWork;
let najafAccountant: string;
let store: string;

beforeAll(async () => {
  w = await createBranchWork();
  const signed = async (role: string, branchId: number) =>
    w.signIn(await w.addPerson(role, "branch", { branchId }));
  najafAccountant = await signed("accountant", w.najaf.id);
  store = await signed("operations", w.basra.id);
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const read = (number: string, cookie = w.cookies.admin) =>
  w.must<Shipment>(cookie, "GET", `/api/shipments/${number}`);
const deliver = async (codAmount = 73_000) => {
  const number = await w.stored({ codAmount });
  await deliverBy(w, w.people.courier, w.cookies.courier, number, codAmount);
  return number;
};
const count = () => countCash(w, w.people.courier, w.cookies.courier);
const pay = () =>
  w.must<Payout>(najafAccountant, "POST", "/api/payouts", {
    ...{ merchantId: w.shop, method: "sent", amount: null },
  });

test("قبل التسليم مالها عند الزبون، ولا مستند ولا دور في المال", async () => {
  const { money } = await read(await w.stored());
  expect(money).toMatchObject({ place: "customer", due: null, holderName: null, papers: [] });
  expect(moneyTurn(money)).toBeNull();
});

test("الراجعة لا مال لها", async () => {
  const number = await w.stored();
  await w.owner.query("update shipments set direction = 'return' where number = $1", [number]);
  expect((await read(number)).money).toMatchObject({ place: null, due: null, papers: [] });
});

test("عند المندوب، ثم إقفاله باسم من عدّه، ثم دفعة التاجر بدور كل مرحلة", async () => {
  const number = await deliver();
  const before = (await read(number)).money;
  const courier = await w.owner.query("select full_name from users where id = $1", [
    w.people.courier.id,
  ]);
  expect(before).toMatchObject({
    ...{ place: "courier", holderName: courier.rows[0]?.full_name, papers: [] },
    branchName: w.basra.name,
    since: expect.any(String),
  });
  expect(moneyTurn(before)).toContain(`محاسب ${w.basra.name}`);

  const closingId = await count();
  const counted = (await read(number)).money;
  const closing = { kind: "closing", id: closingId, by: expect.any(String), isDone: true };
  expect(counted).toMatchObject({ place: "branch", due: "available", papers: [closing] });
  expect(moneyTurn(counted)).toContain(`محاسب ${w.najaf.name}`);

  const { id } = await pay();
  const papers = [closing, { kind: "payout", id, isDone: false }];
  const reserved = (await read(number)).money;
  expect(reserved).toMatchObject({ due: "reserved", papers });
  expect(moneyTurn(reserved)).not.toBeNull();

  await w.owner.query("update payouts set status = 'paid', paid_at = now() where id = $1", [id]);
  await w.owner.query("update merchant_dues set paid_at = now() where payout_id = $1", [id]);
  const paid = (await read(number)).money;
  expect(paid).toMatchObject({ place: "paid", isMerchantPaid: true });
  expect(paid.papers[1]).toMatchObject({ kind: "payout", isDone: true });
  expect(moneyTurn(paid)).toBeNull();
});

test("كل واحد يفتح ما يحق له وحده، والرابط الذي لا يحق له يُرفض فعلاً", async () => {
  const number = await deliver();
  const closingId = await count();
  const { id } = await pay();
  const opens = async (cookie: string) =>
    (await read(number, cookie)).money.papers.map(({ kind, opens }) => [kind, opens]);
  const status = async (cookie: string) => [
    (await w.call(cookie, "GET", `/api/cash-closings/${closingId}`)).statusCode === 200,
    (await w.call(cookie, "GET", `/api/payouts/${id}`)).statusCode === 200,
  ];
  const staff: [string, "branch" | "company"][] = [
    ...["branch_manager", "supervisor", "accountant", "support"].map((role): [string, "branch"] => [
      role,
      "branch",
    ]),
    ...["accountant", "support", "auditor"].map((role): [string, "company"] => [role, "company"]),
  ];
  for (const [role, scope] of staff) {
    const place = scope === "branch" ? { branchId: w.basra.id } : {};
    const cookie = await w.signIn(await w.addPerson(role, scope, place));
    const [closing, payout] = await status(cookie);
    expect(await opens(cookie), `${role} ${scope}`).toEqual([
      ["closing", closing],
      ["payout", payout],
    ]);
  }
  expect(await opens(store)).toEqual([
    ["closing", false],
    ["payout", false],
  ]);
  expect((await w.call(w.cookies.mosulManager, "GET", `/api/shipments/${number}`)).statusCode).toBe(
    404,
  );
});

test("من عدّه رابط لمن يفتح ملفه، واسم فقط لغيره", async () => {
  const number = await deliver();
  await count();
  const counter = async (cookie: string) => (await read(number, cookie)).money.papers[0];
  const seen = await counter(w.cookies.admin);
  expect(seen?.byId).toEqual(expect.any(String));
  const file = await w.must<UserList>(w.cookies.admin, "GET", `/api/users?id=${seen?.byId}`);
  expect(file.items).toMatchObject([{ fullName: seen?.by }]);
  expect(await counter(store)).toMatchObject({ by: seen?.by, byId: null });
  // مدير الفرع الآخر يرى الشحنة لأنها من فرعه، ومن عدّ نقدها ليس من موظفيه
  const najafManager = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
  );
  expect(await counter(najafManager)).toMatchObject({ by: seen?.by, byId: null });
});

test("من يعدّ النقد يعرف مكانه ولا يعرف مبلغه", async () => {
  const number = await deliver();
  const seen = await read(number, w.cookies.witness);
  expect(seen).toMatchObject({ codAmount: null, money: { place: "courier" } });
  expect(JSON.stringify(seen)).not.toContain("73000");
});

test("القضية التي أوقفت حقها لا تظهر لمن لا يفتحها", async () => {
  const number = await deliver();
  await count();
  await w.owner.query("update merchant_dues set held_by_case_id = 999999");
  const { money } = await read(number);
  expect(money).toMatchObject({ due: "held", papers: [{ kind: "closing" }] });
  expect(moneyTurn(money)).toBe("من يحقق في مشكلتها");
});
