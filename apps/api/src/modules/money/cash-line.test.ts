import type { CashStop } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let cashier: Person;
let treasurer: Person;

beforeAll(async () => {
  w = await createBranchWork();
  cashier = await w.addPerson("accountant", "branch", { branchId: w.basra.id });
  treasurer = await w.addPerson("accountant", "company");
});
beforeEach(async () => {
  await resetMoney(w);
  await putInBox(w, cashier.id, w.basra.id, 300_000);
  await putInBox(w, treasurer.id, null, 900_000);
  const number = await w.stored();
  await w.goOut(w.people.courier, number);
  await w.mustAct(w.cookies.courier, number, "deliver");
});
afterAll(() => w.close());

const line = (cookie: string, query = "") =>
  w.must<CashStop[]>(cookie, "GET", `/api/cash-line${query}`);
const amounts = (stops: CashStop[]) => stops.map(({ code, amount }) => [code, amount]);

test("الإدارة ترى المحطات الأربع، ومن بيده النقد ومنذ متى", async () => {
  const stops = await line(w.cookies.admin);
  expect(amounts(stops)).toEqual([
    ["couriers", 50_000],
    ["branches", 300_000],
    ["on_the_way", 0],
    ["company", 900_000],
  ]);
  expect(stops[0]?.holders).toEqual([
    {
      userId: w.people.courier.id,
      name: expect.any(String),
      branchName: w.basra.name,
      amount: 50_000,
      since: expect.any(String),
    },
  ]);
});

test("الفرع يرى نقده وحده، ولا يرى صندوق الإدارة ولا فرعاً آخر", async () => {
  const boxes = [
    ["branches", 300_000],
    ["on_the_way", 0],
  ];
  expect(amounts(await line(w.cookies.manager)).slice(1)).toEqual(boxes);
  expect(amounts(await line(w.cookies.admin, `?branchId=${w.basra.id}`))).toEqual([
    ["couriers", 50_000],
    ...boxes,
  ]);
  const other = await line(w.cookies.manager, `?branchId=${w.najaf.id}`);
  expect(other.every(({ amount, holders }) => amount === 0 && holders.length === 0)).toBe(true);
});

test("من يشهد على الإقفال يعرف من يحمل نقداً، لا كم يحمل", async () => {
  const [couriers] = await line(w.cookies.manager);
  expect(couriers).toMatchObject({
    code: "couriers",
    amount: null,
    count: 1,
    holders: [{ userId: w.people.courier.id, amount: null }],
  });
});

test("من يعدّ النقد لا يراه", async () => {
  const cookie = await w.signIn(cashier);
  expect((await w.call(cookie, "GET", "/api/cash-line")).statusCode).toBe(403);
});
