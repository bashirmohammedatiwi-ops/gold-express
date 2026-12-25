import type { Expense } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let cashier: Person;
let cashierCookie: string;
let treasurer: Person;
let treasurerCookie: string;
let regionManager: string;

beforeAll(async () => {
  w = await createBranchWork();
  cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  cashierCookie = await w.signIn(cashier);
  treasurer = await w.addPerson("accountant", "company");
  treasurerCookie = await w.signIn(treasurer);
  regionManager = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const post = (cookie: string, path: string, body?: object) =>
  w.call(cookie, "POST", `/api/expenses${path}`, body);
const ask = async (cookie: string, amount: number, over: object = {}): Promise<Expense> =>
  (
    await post(cookie, "", {
      branchId: null,
      category: "fuel",
      amount,
      description: "وقود سيارة الفرع",
      receipt: "221",
      ...over,
    })
  ).json();

test("المحاسب يعدّه، والمدير يوافق، ثم يخرج من الصندوق مصروفاً على الفرع", async () => {
  await putInBox(w, cashier.id, w.basra.id, 200_000);
  const expense = await ask(cashierCookie, 60_000);
  expect(expense).toMatchObject({ branchId: w.basra.id, status: "requested", actions: ["cancel"] });
  expect((await post(cashierCookie, `/${expense.id}/pay`)).statusCode).toBe(403);
  expect((await post(w.cookies.mosulManager, `/${expense.id}/approve`)).statusCode).toBe(404);
  expect((await post(w.cookies.manager, `/${expense.id}/approve`)).json().status).toBe("approved");
  expect((await post(cashierCookie, `/${expense.id}/pay`)).json().status).toBe("paid");
  expect(await balances(w)).toMatchObject({ cash_box: 140_000, operating_expense: 60_000 });
  expect((await post(cashierCookie, `/${expense.id}/pay`)).statusCode).toBe(403);
});

test("فوق حد المدير يوافق الإقليم أو الإدارة، ولا يوافق أحد على ما أعدّه", async () => {
  const large = await ask(cashierCookie, 150_000);
  expect(large.isAboveLimit).toBe(true);
  expect((await post(w.cookies.manager, `/${large.id}/approve`)).statusCode).toBe(403);
  expect((await post(regionManager, `/${large.id}/approve`)).statusCode).toBe(200);
  const own = await ask(w.cookies.manager, 10_000);
  expect((await post(w.cookies.manager, `/${own.id}/approve`)).statusCode).toBe(403);
  expect((await post(regionManager, `/${own.id}/approve`)).statusCode).toBe(200);
});

test("مصروف الإدارة لا يراه الفرع، ولا يُدفع ما ليس في الصندوق", async () => {
  const hq = await ask(treasurerCookie, 40_000, { category: "rent" });
  expect(hq).toMatchObject({ branchId: null, branchName: null });
  const { items } = (await w.call(w.cookies.manager, "GET", "/api/expenses")).json();
  expect(items).toEqual([]);
  await post(w.cookies.admin, `/${hq.id}/approve`);
  expect((await post(treasurerCookie, `/${hq.id}/pay`)).json().code).toBe("box_too_small");
  await putInBox(w, treasurer.id, null, 50_000);
  expect((await post(treasurerCookie, `/${hq.id}/pay`)).statusCode).toBe(200);
});

test("الرفض والإلغاء بسبب مكتوب", async () => {
  const first = await ask(cashierCookie, 5000);
  expect((await post(w.cookies.manager, `/${first.id}/reject`, { note: "" })).statusCode).toBe(422);
  const rejected = (
    await post(w.cookies.manager, `/${first.id}/reject`, { note: "بلا وصل" })
  ).json();
  expect(rejected).toMatchObject({ status: "rejected", note: "بلا وصل", actions: [] });
  const second = await ask(cashierCookie, 5000);
  expect((await post(cashierCookie, `/${second.id}/cancel`, { note: "خطأ" })).json().status).toBe(
    "cancelled",
  );
});
