import {
  type CouriersReport,
  courierList,
  type FilterValues,
  type Pickup,
  type PickupsReport,
  type ShipmentTotals,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { deliverBy } from "../../../test/money.ts";

let w: BranchWork;
const TODAY = { from: inDays(0), to: inDays(0) };

beforeAll(async () => {
  w = await createBranchWork();
  const { courier, courier2 } = w.people;
  const [first, second, failed] = [await w.stored(), await w.stored(), await w.stored()];
  for (const number of [first, second]) {
    await deliverBy(w, courier, w.cookies.courier, number, 50_000);
  }
  await w.goOut(courier, failed);
  await w.accept(courier);
  await w.mustAct(w.cookies.courier, failed, "fail_attempt", { reason: "no_answer" });
  await deliverBy(w, courier2, w.cookies.courier2, await w.stored(), 50_000);
  await w.owner.query(
    "update shipments set went_out_at = status_changed_at - interval '2 hours' where number = $1",
    [first],
  );
  await w.owner.query(
    "update shipments set went_out_at = status_changed_at - interval '5 hours' where number = $1",
    [second],
  );
});
afterAll(() => w.close());

const report = (cookie: string, query: object = {}) =>
  w.must<CouriersReport>(
    cookie,
    "GET",
    `/api/reports/couriers?${new URLSearchParams({ ...TODAY, ...query })}`,
  );
const listed = async (cookie: string, filters: FilterValues) =>
  (
    await w.must<ShipmentTotals>(
      cookie,
      "GET",
      `/api/shipments/totals?${new URLSearchParams(filters as Record<string, string>)}`,
    )
  ).count;

test("لكل مندوب ما سلّمه وما لم ينجح ووسيط ساعاته، وكل رقم يفتح شحناته", async () => {
  const { items, total } = await report(w.cookies.manager);
  expect(items.map(({ key }) => key)).toEqual([w.people.courier.id, w.people.courier2.id]);
  expect(items[0]).toMatchObject({ delivered: 2, failed: 1, worked: 1, days: [2] });
  expect(items[0]?.hours).toEqual({ value: 3.5, sample: 2 });
  expect(total).toMatchObject({ delivered: 3, failed: 1, differences: 0 });
  for (const { key, delivered, failed } of items) {
    const query = { ...TODAY, by: "courier" } as const;
    const { manager } = w.cookies;
    expect(await listed(manager, courierList(query, { key, result: "delivered" }))).toBe(delivered);
    expect(await listed(manager, courierList(query, { key, result: "failed" }))).toBe(failed);
  }
});

test("الأيام: كم مندوباً عمل. وأيام مندوب واحد معها ساعاته", async () => {
  const { items } = await report(w.cookies.manager, { by: "day" });
  expect(items).toMatchObject([{ key: TODAY.from, worked: 2, delivered: 3, hours: null }]);
  const query = { by: "day", courierId: w.people.courier.id } as const;
  const alone = await report(w.cookies.manager, query);
  expect(alone.items).toMatchObject([{ worked: 1, delivered: 2, hours: { sample: 2 } }]);
  const filters = courierList({ ...TODAY, ...query }, { key: TODAY.from, result: "delivered" });
  expect(await listed(w.cookies.manager, filters)).toBe(2);
});

test("فروق النقد: عدد ما أُقفل بعد عدّه. ونقد لم يُعدّ لا يظهر منه شيء", async () => {
  const { courier2: courier } = w.people;
  // معه 50,000 لم تُعدّ. لا خانة لمبلغ في التقرير، ولا يُقال إن عنده ما لم يُعدّ
  const waiting = await report(w.cookies.manager);
  expect(Object.keys(waiting.items[1] ?? {}).sort()).toEqual(
    ["days", "delivered", "differences", "failed", "hours", "key", "name", "note", "worked"].sort(),
  );
  expect(waiting.total.differences).toBe(0);
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  await w.must(w.cookies.witness, "POST", `/api/couriers/${courier.id}/cash-counts`, {
    notes: { "25000": 2 },
  });
  expect((await report(w.cookies.manager)).total.differences).toBe(0);
  await w.owner.query(
    `update cash_closings set counted = owed - commission - 1000, closed_at = coalesce(closed_at, now())
     where courier_id = $1`,
    [courier.id],
  );
  const { items, total } = await report(w.cookies.manager, { sort: "differences" });
  expect(items.map(({ differences }) => differences)).toEqual([1, 0]);
  expect(total.differences).toBe(1);
  // من لا يرى إقفالات النقد لا يُقال له إنها صفر
  await w.owner.query(
    `update roles set permissions = array_remove(array_remove(array_remove(permissions,
      'couriers.supervise'), 'cash.receive'), 'money.read') where key = 'branch_manager'`,
  );
  expect((await report(w.cookies.manager)).total.differences).toBeNull();
});

test("مدير فرع آخر لا يرى مندوبي هذا الفرع، والمندوب والمحاسب لا يفتحانه", async () => {
  expect(await report(w.cookies.mosulManager)).toMatchObject({ items: [], rows: 0 });
  for (const cookie of [w.cookies.courier, w.cookies.witness]) {
    for (const name of ["couriers", "pickups"]) {
      expect((await w.call(cookie, "GET", `/api/reports/${name}`)).statusCode).toBe(403);
    }
  }
});

test("الاستلام: لمن أنجزه، وفي موعده. ومن عاد بلا شحنات يبقى مكتوباً عليه", async () => {
  const { courier, courier2 } = w.people;
  const ask = async () => {
    const { rows } = await w.owner.query<{ id: number }>(
      `insert into pickups (request_id, merchant_id, branch_id, day, part, due_at, asked_by,
        asked_by_name) values (gen_random_uuid(), $1, $2, $3, 'morning', now() + interval '1 hour',
        $4, 'فاطمة') returning id`,
      [w.shop, w.basra.id, TODAY.from, courier.id],
    );
    return rows[0]?.id ?? 0;
  };
  const id = await ask();
  const give = (to: { id: string }) =>
    w.must(w.cookies.manager, "PUT", `/api/pickups/${id}/courier`, { courierId: to.id });
  await give(courier);
  await w.must(w.cookies.courier, "POST", `/api/pickups/${id}/miss`, { reason: "closed" });
  await give(courier2);
  await w.owner.query("update pickups set status = 'done', ended_at = now() where id = $1", [id]);
  const open = await ask();
  const { items, total } = await w.must<PickupsReport>(
    w.cookies.admin,
    "GET",
    `/api/reports/pickups?${new URLSearchParams(TODAY)}`,
  );
  expect(items.map(({ key, asked, done, onTime, missed }) => [key, asked, done, onTime, missed]))
    // المنجز أولاً، ثم ما لم يُسند، ثم من عاد بلا شيء
    .toEqual([
      [courier2.id, 1, 1, 1, 0],
      [null, 1, 0, 0, 0],
      [courier.id, 0, 0, 0, 1],
    ]);
  expect(total).toEqual({ asked: 2, done: 1, onTime: 1, missed: 1 });
  const left = await w.must<{ items: Pickup[] }>(w.cookies.admin, "GET", "/api/pickups");
  expect(left.items.map((pickup) => pickup.id)).toEqual([open]);
});
