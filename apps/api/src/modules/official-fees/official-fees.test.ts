import type { OfficialFeeMonth, OfficialFees } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";

let w: BranchWork;
let admin: string;
let accountant: string;

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  accountant = await w.signIn(await w.addPerson("accountant", "company"));
});
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from official_fees");
  await w.owner.query("delete from branch_days");
});
afterAll(() => w.close());

const add = (body: object, cookie = admin) =>
  w.call(cookie, "POST", "/api/official-fees", {
    name: "رسم المنصة",
    kind: "per_shipment",
    value: 250,
    startsOn: "2026-01-01",
    ...body,
  });
const read = () => w.must<OfficialFees>(accountant, "GET", "/api/official-fees");
const thisMonth = async (): Promise<OfficialFeeMonth> => {
  const [month] = (await read()).months;
  if (!month) throw new Error("the current month is always there");
  return month;
};
/** يوم من شهرنا أو شهر مضى، وفيه ما سُلّم وأجوره */
const work = (daysAfterMonthStart: number, delivered: number, fees: number, monthsAgo = 0) =>
  w.owner.query(
    `insert into branch_days (day, branch_id, delivered, fees)
     values ((date_trunc('month', now() at time zone 'Asia/Baghdad')
       - make_interval(months => $1) + make_interval(days => $2))::date, $3, $4, $5)`,
    [monthsAgo, daysAfterMonthStart, w.basra.id, delivered, fees],
  );
const dayOfMonth = async (day: number) => `${(await thisMonth()).month.slice(0, 8)}0${day}`;

test("أجرة كل تسليم تدخل يومه، وتخرج منه إذا صُحح", async () => {
  const number = await w.stored();
  await w.goOut(w.people.courier, number);
  await w.mustAct(w.cookies.manager, number, "force_deliver", { note: "سلّمها ونسي أن يسجل" });
  const { rows } = await w.owner.query("select fee from shipments where number = $1", [number]);
  const fee = Number(rows[0].fee);
  expect(fee).toBeGreaterThan(0);
  expect(await thisMonth()).toMatchObject({ delivered: 1, revenue: fee });
  await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "لم تصل الزبون" });
  expect(await thisMonth()).toMatchObject({ delivered: 0, revenue: 0 });
});

test("المبلغ عن كل شحنة، والنسبة من أجور الشهر كلها مرة واحدة", async () => {
  await add({});
  await add({ name: "ضريبة", kind: "percent", value: 2.5 });
  await work(0, 3, 15_010);
  await work(1, 2, 10_010);
  const month = await thisMonth();
  expect(month).toMatchObject({ delivered: 5, revenue: 25_020 });
  // 25,020 × 2.5% = 625.5، ولو حُسب كل يوم وحده لصارت 625
  expect(month.due.map(({ name, amount }) => [name, amount]).sort()).toEqual([
    ["رسم المنصة", 1250],
    ["ضريبة", 626],
  ]);
});

test("رسم تغيّر في وسط الشهر: كل يوم برقمه، والشهر الماضي لا يتغير", async () => {
  const { id } = (await add({})).json();
  await work(0, 4, 20_000, 1);
  await work(0, 4, 20_000);
  await work(1, 2, 10_000);
  const [first, second] = [await dayOfMonth(1), await dayOfMonth(2)];
  await w.must(admin, "POST", `/api/official-fees/${id}/end`, { endsOn: first });
  await add({ value: 500, startsOn: second });
  const [now, before] = (await read()).months;
  expect(now?.due.map(({ amount }) => amount).sort()).toEqual([1000, 1000]);
  expect(before?.due.map(({ amount }) => amount)).toEqual([1000]);
  const again = await w.call(admin, "POST", `/api/official-fees/${id}/end`, { endsOn: second });
  expect(again.statusCode).toBe(422);
});

test("ما دُفع هو مصروفات الرسوم المدفوعة وحدها", async () => {
  const expense = (category: string, status: string, amount: number) =>
    w.owner.query(
      `insert into expenses (category, amount, description, status, prepared_by, prepared_by_name, 
paid_at)
       select $1, $3, 'رسوم', $2, id, full_name,
         case when $2 = 'paid' then now() end
       from users limit 1`,
      [category, status, amount],
    );
  await expense("fees", "paid", 90_000);
  await expense("fees", "approved", 10_000);
  await expense("fuel", "paid", 5_000);
  expect((await thisMonth()).paid).toBe(90_000);
});

test("رقم لا يصح يُرد إلى خانته", async () => {
  for (const wrong of [
    { value: 250.5 },
    { value: 0 },
    { kind: "percent", value: 101 },
    { kind: "percent", value: 2.555 },
  ]) {
    const refused = await add(wrong);
    expect(refused.statusCode).toBe(422);
    expect(refused.json().fields).toHaveProperty("value");
  }
  const { id } = (await add({})).json();
  const early = await w.call(admin, "POST", `/api/official-fees/${id}/end`, {
    endsOn: "2025-12-31",
  });
  expect(early.json().fields).toHaveProperty("endsOn");
});

test("يراها محاسب الإدارة ولا يغيّرها، ولا يصل إليها الفرع", async () => {
  const { id } = (await add({})).json();
  expect((await read()).fees).toHaveLength(1);
  expect((await add({}, accountant)).statusCode).toBe(403);
  const manager = w.cookies.manager;
  expect((await w.call(manager, "GET", "/api/official-fees")).statusCode).toBe(403);
  expect((await w.call(manager, "DELETE", `/api/official-fees/${id}`)).statusCode).toBe(403);
  await w.must(admin, "DELETE", `/api/official-fees/${id}`);
  expect((await read()).fees).toEqual([]);
});
