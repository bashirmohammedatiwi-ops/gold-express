import { randomUUID } from "node:crypto";
import type { PickupTimeBody } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

interface Options {
  times: PickupTimeBody[];
  couriers: { courierId: string; courierName: string; onLeave: boolean }[];
}
const path = (id: number) => `/api/pickups/options?branchId=${id}`;

test("خيارات الاستلام لمن يعمل عليه في فرعه فقط", async () => {
  const { store, supervisor, witness } = w.cookies;
  const here = path(w.basra.id);
  expect((await w.call(witness, "GET", here)).statusCode).toBe(403);
  expect((await w.call(store, "GET", path(w.najaf.id))).statusCode).toBe(404);
  expect((await w.call(supervisor, "GET", "/api/pickups/options")).statusCode).toBe(422);
  expect(await w.must<Options>(supervisor, "GET", here)).toEqual(
    await w.must<Options>(store, "GET", here),
  );
});

test("يعرض المندوب النشط واسمه وإجازة اليوم فقط، دون مندوب فرع آخر أو متوقف", async () => {
  const { courier, courier2 } = w.people;
  await w.addPerson("courier", "branch", { branchId: w.basra.id }, { isActive: false });
  await w.owner.query(
    "insert into courier_leaves (courier_id,from_day,to_day) values ($1,$3,$3),($2,$4,$4)",
    [courier.id, courier2.id, inDays(0), inDays(1)],
  );
  const { couriers } = await w.must<Options>(w.cookies.store, "GET", path(w.basra.id));
  expect(couriers).toHaveLength(2);
  const tomorrow = await w.must<Options>(
    w.cookies.store,
    "GET",
    `${path(w.basra.id)}&day=${inDays(1)}`,
  );
  expect(tomorrow.couriers.find((c) => c.courierId === courier.id)?.onLeave).toBe(false);
  expect(tomorrow.couriers.find((c) => c.courierId === courier2.id)?.onLeave).toBe(true);
  expect(couriers).toEqual(
    expect.arrayContaining([
      { courierId: courier.id, courierName: `courier ${courier.phone}`, onLeave: true },
      { courierId: courier2.id, courierName: `courier ${courier2.phone}`, onLeave: false },
    ]),
  );
});

test("يتجاوز موعدا الفرع عطلته وعطلة الشركة وتقبل شاشة الاستلام الموعد المعروض", async () => {
  const { najafStore } = w.cookies;
  const { id } = w.najaf;
  await w.owner.query(
    "insert into holidays (branch_id,day,name) values (null,$1,'عطلة عامة'),($2,$3,'عطلة الفرع')",
    [inDays(0), id, inDays(1)],
  );
  await w.owner.query(
    `insert into work_rules (branch_id,rules,days_off) values ($1,'{"closesAt":18}','{}')`,
    [id],
  );
  const { times } = await w.must<Options>(najafStore, "GET", path(id));
  expect(times).toEqual([
    { day: inDays(2), part: "morning" },
    { day: inDays(2), part: "afternoon" },
  ]);
  const driver = w.people.najafDriver.id;
  await w.owner.query("insert into courier_leaves (courier_id,from_day,to_day) values ($1,$2,$2)", [
    driver,
    inDays(2),
  ]);
  await w.owner.query("update merchants set pickup_courier_id=$1 where id=$2", [driver, w.shop]);
  const created = await w.must<{ id: number }>(najafStore, "POST", "/api/pickups", {
    requestId: randomUUID(),
    merchantId: w.shop,
    storeId: null,
    note: null,
    ...times[1],
  });
  const saved = await w.owner.query("select due_at,courier_id from pickups where id=$1", [
    created.id,
  ]);
  expect(saved.rows[0]?.courier_id).toBeNull();
  const denied = await w.call(najafStore, "PUT", `/api/pickups/${created.id}/courier`, {
    courierId: driver,
  });
  expect(denied.statusCode).toBe(422);
  expect(denied.json().fields.courierId).toContain("إجازة");
  await w.owner.query("delete from courier_leaves where courier_id=$1", [driver]);
  await w.must(najafStore, "PUT", `/api/pickups/${created.id}/courier`, { courierId: driver });
  await w.owner.query("insert into courier_leaves (courier_id,from_day,to_day) values ($1,$2,$2)", [
    driver,
    inDays(2),
  ]);
  const move = await w.call(najafStore, "PUT", `/api/pickups/${created.id}/time`, times[0]);
  expect(move.statusCode).toBe(422);
  expect(move.json().fields.day).toContain("غير متاح");
  expect(saved.rows[0]?.due_at).toEqual(new Date(`${inDays(2)}T18:00:00+03:00`));
});
