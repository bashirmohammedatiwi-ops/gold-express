import {
  addDays,
  EXPENSE_BACK_DAYS,
  type Expense,
  type ExpenseSums,
  isoDayOf,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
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

test("الطلب نفسه مرتين مصروف واحد، وموافقتان أو دفعتان معاً تتم واحدة منهما", async () => {
  await putInBox(w, cashier.id, w.basra.id, 200_000);
  const [first, again] = await Promise.all([
    ask(cashierCookie, 60_000),
    ask(cashierCookie, 60_000),
  ]);
  expect(again.id).toBe(first.id);
  // إيصال آخر مصروف آخر، ولو تساوى كل ما عداه
  const other = await ask(cashierCookie, 60_000, { receipt: "222" });
  expect(other.id).not.toBe(first.id);
  const together = async (cookies: string[], step: string) => {
    const sent = cookies.map((cookie) => post(cookie, `/${first.id}/${step}`));
    return (await Promise.all(sent)).map(({ statusCode }) => statusCode).sort();
  };
  expect(await together([w.cookies.manager, regionManager], "approve")).toEqual([200, 403]);
  expect(await together([cashierCookie, cashierCookie], "pay")).toEqual([200, 403]);
  expect(await balances(w)).toMatchObject({ cash_box: 140_000, operating_expense: 60_000 });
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

describe("أيام المصروف", () => {
  const today = isoDayOf(new Date());
  const ago = (days: number) => addDays(today, -days);
  const listed = async (cookie: string, query: string) =>
    (await w.must<{ items: Expense[] }>(cookie, "GET", `/api/expenses?${query}`)).items.map(
      ({ id }) => id,
    );
  const sums = (cookie: string, query: string) =>
    w.must<ExpenseSums>(cookie, "GET", `/api/expenses/sums?${query}`);

  test("يوم المصروف غير يوم إدخاله ويوم دفعه، وكل واحد منها يُسأل عنه وحده", async () => {
    await putInBox(w, cashier.id, w.basra.id, 200_000);
    const bill = await ask(cashierCookie, 60_000, { category: "utilities", spentOn: ago(40) });
    const fuel = await ask(cashierCookie, 20_000);
    expect([bill.spentOn, fuel.spentOn]).toEqual([ago(40), today]);
    await post(w.cookies.manager, `/${bill.id}/approve`);
    await post(cashierCookie, `/${bill.id}/pay`);
    const old = `from=${ago(45)}&to=${ago(35)}`;
    const now = "from=today&to=today";
    expect(await listed(cashierCookie, old)).toEqual([bill.id]);
    expect(await listed(cashierCookie, now)).toEqual([fuel.id]);
    expect(await listed(cashierCookie, `${now}&by=entered`)).toEqual([fuel.id, bill.id]);
    expect(await listed(cashierCookie, `${now}&by=paid`)).toEqual([bill.id]);
    expect(await listed(cashierCookie, `${old}&by=paid`)).toEqual([]);
  });

  test("المجموع بنداً بنداً: المدفوع وحده مصروف، وما ينتظر بجانبه، والمرفوض لا يُعدّ", async () => {
    await putInBox(w, cashier.id, w.basra.id, 200_000);
    for (const amount of [30_000, 10_000]) {
      const { id } = await ask(cashierCookie, amount);
      await post(w.cookies.manager, `/${id}/approve`);
      await post(cashierCookie, `/${id}/pay`);
    }
    await ask(cashierCookie, 5000, { category: "supplies" });
    const refused = await ask(cashierCookie, 7000);
    await post(w.cookies.manager, `/${refused.id}/reject`, { note: "بلا وصل" });
    await ask(treasurerCookie, 9000, { category: "rent" });
    const mine = await sums(cashierCookie, "from=today&to=today");
    expect(mine).toEqual({
      items: [
        { category: "fuel", paid: 40_000, count: 2, waiting: 0 },
        { category: "supplies", paid: 0, count: 0, waiting: 5000 },
      ],
      total: { paid: 40_000, count: 2, waiting: 5000 },
    });
    // فرع آخر لا يرى منها شيئاً، والإقليم يرى فروعه، والإدارة ترى مصروفها معها
    expect((await sums(w.cookies.mosulManager, "from=today&to=today")).items).toEqual([]);
    expect((await sums(regionManager, "from=today&to=today")).total.paid).toBe(40_000);
    expect((await sums(treasurerCookie, "from=today&to=today")).total.waiting).toBe(14_000);
    const office = await sums(treasurerCookie, "from=today&to=today&office=true");
    expect(office.items).toEqual([{ category: "rent", paid: 0, count: 0, waiting: 9000 }]);
    expect(await listed(treasurerCookie, "office=true")).toHaveLength(1);
    expect(await listed(treasurerCookie, `regionId=${w.south.id}`)).toHaveLength(4);
  });

  test("لا يوم لم يأتِ، ولا وصل مضى عليه وقت طويل، ولا مدة أطول من تقرير", async () => {
    const refusal = async (spentOn: string) =>
      (
        await post(cashierCookie, "", {
          ...{ branchId: null, category: "fuel", amount: 5000, description: "وقود السيارة" },
          ...{ receipt: null, spentOn },
        })
      ).json().fields;
    expect(await refusal(addDays(today, 1))).toHaveProperty("spentOn");
    expect(await refusal(ago(EXPENSE_BACK_DAYS + 1))).toHaveProperty("spentOn");
    const long = `/api/expenses/sums?from=${ago(200)}&to=today`;
    expect((await w.call(cashierCookie, "GET", long)).statusCode).toBe(422);
  });
});
