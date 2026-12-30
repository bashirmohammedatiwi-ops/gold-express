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
  const empty = await line(w.cookies.admin, `?branchId=${w.najaf.id}`);
  expect(empty.every(({ amount, holders }) => amount === 0 && holders.length === 0)).toBe(true);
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

test("الفرع خارج النطاق ليس صفراً، حتى في التصدير ومن حساب الإقليم", async () => {
  const person = await w.addPerson("region_manager", "region", { regionId: w.south.id });
  const region = await w.signIn(person);
  expect(amounts(await line(region, `?branchId=${w.basra.id}`))).toContainEqual([
    "branches",
    300_000,
  ]);
  for (const path of ["/api/cash-line?", "/api/exports/cash-line?format=xlsx&"]) {
    for (const [cookie, branchId] of [
      [w.cookies.manager, w.najaf.id],
      [region, w.mosul.id],
      [w.cookies.admin, 2147483647],
    ] as const) {
      const res = await w.call(cookie, "GET", `${path}branchId=${branchId}`);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ code: "not_found" });
      expect(res.body).not.toContain(cashier.id);
    }
  }
});
test("خط النقد يتأكد من الموظف ولا يُخزّن", async () => {
  const cookie = w.cookies.manager;
  const { user } = await w.must<{ user: { id: string } }>(cookie, "GET", "/api/auth/me");
  const read = (id: string) =>
    w.app.inject({
      method: "GET",
      url: "/api/cash-line",
      headers: { "x-expected-user-id": id },
      cookies: { dahab_session: cookie },
    });
  const valid = await read(user.id);
  expect(valid.statusCode).toBe(200);
  expect(valid.headers["cache-control"]).toContain("no-store");
  expect(valid.json()).toEqual(await line(cookie));
  const changed = await read(cashier.id);
  expect(changed.statusCode).toBe(409);
  expect(changed.json()).toMatchObject({ code: "work_changed" });
  expect(changed.body).not.toContain(w.people.courier.id);
  expect((await read("bad")).statusCode).toBe(422);
});
