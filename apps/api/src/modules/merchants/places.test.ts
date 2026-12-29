import { randomUUID } from "node:crypto";
import type { MerchantPlaces, PickupList } from "@dahab/shared";
import { pickupTimes } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

/** أماكن الاستلام: من يستلم منها، وما ينقصها */

let w: BranchWork;
let store: number;

beforeAll(async () => {
  w = await createBranchWork();
  // بلا عطل، فلا يغيّر يوم تشغيل الاختبار نتيجته
  await w.owner.query(
    "insert into work_rules (branch_id, rules, days_off) values (null, '{}', '{}')",
  );
  store = (
    await w.must<{ id: number }>(w.cookies.admin, "POST", `/api/merchants/${w.shop}/stores`, {
      ...{ name: "ليان البصرة", branchId: w.basra.id, address: null },
    })
  ).id;
});
beforeEach(() =>
  w.owner.query(`delete from pickups; update stores set pickup_courier_id = null;
    update merchants set pickup_courier_id = null`),
);
afterAll(() => w.close());

const list = async (query: Record<string, string> = {}, cookie = w.cookies.admin) =>
  (
    await w.must<MerchantPlaces>(
      cookie,
      "GET",
      `/api/merchant-places?${new URLSearchParams(query)}`,
    )
  ).items;
const set = (
  courierId: string | null,
  cookie = w.cookies.manager,
  storeId: number | null = store,
) => w.call(cookie, "PUT", `/api/merchants/${w.shop}/pickup-courier`, { storeId, courierId });
const ask = async () => {
  const [time] = pickupTimes(new Date(), { calendar: { daysOff: [], holidays: [] } });
  const { id } = await w.must<{ id: number }>(w.cookies.supervisor, "POST", "/api/pickups", {
    ...{ requestId: randomUUID(), merchantId: w.shop, storeId: store, note: null },
    ...time,
  });
  const { items } = await w.must<PickupList>(
    w.cookies.supervisor,
    "GET",
    `/api/pickups?branchId=${w.basra.id}`,
  );
  return items.find((one) => one.id === id);
};

test("متجر يعمل مكان وحده، والتاجر بلا متاجر مكان. وكل فرع يرى أماكنه", async () => {
  expect(await list()).toMatchObject([
    { merchantId: w.shop2, storeId: null, branchId: w.najaf.id, courierId: null },
    { merchantId: w.shop, storeId: store, storeName: "ليان البصرة", branchId: w.basra.id },
  ]);
  expect(await list({}, w.cookies.manager)).toMatchObject([{ storeId: store }]);
  expect(await list({}, w.cookies.mosulManager)).toEqual([]);
  expect(await list({ q: "ليان البصرة" })).toHaveLength(1);
});

test("طلب الاستلام الجديد يُسند إلى مندوب المكان وحده، ومن توقف لا يُسند إليه", async () => {
  expect(await ask()).toMatchObject({ status: "waiting" });
  await w.owner.query("delete from pickups");
  expect((await set(w.people.courier.id, w.cookies.supervisor)).statusCode).toBe(200);
  expect(await list({ lacks: "courier" })).toMatchObject([{ merchantId: w.shop2 }]);
  expect(await ask()).toMatchObject({ status: "assigned", courierId: w.people.courier.id });
  await w.owner.query("delete from pickups");
  await w.owner.query("update users set is_active = false where id = $1", [w.people.courier.id]);
  expect(await ask()).toMatchObject({ status: "waiting", courierId: null });
  await w.owner.query("update users set is_active = true where id = $1", [w.people.courier.id]);
});

test("مندوب فرع آخر لا يُختار، ومن خارج الفرع لا يختار", async () => {
  expect((await set(w.people.najafDriver.id)).json().fields).toHaveProperty("courierId");
  expect((await set(w.people.courier.id, w.cookies.mosulManager)).statusCode).toBe(404);
  expect((await set(w.people.courier.id, w.cookies.witness)).statusCode).toBe(403);
  expect(await list({ lacks: "courier" })).toHaveLength(2);
});

test("ما لا ينشئ شحنات: لم يرسل منذ 30 يوماً، أو لم يرسل منذ فُتح", async () => {
  expect(await list({ lacks: "shipments" })).toEqual([]);
  await w.owner.query(`update merchants set created_at = now() - interval '60 days';
    update stores set created_at = now() - interval '60 days'`);
  expect(await list({ lacks: "shipments" })).toHaveLength(2);
  await w.create({ merchantId: w.shop2 });
  expect(await list({ lacks: "shipments" })).toMatchObject([
    { merchantId: w.shop, storeId: store, lastShipmentAt: null },
  ]);
  await w.owner.query("update shipments set created_at = now() - interval '40 days'");
  expect(await list({ lacks: "shipments" })).toHaveLength(2);
});
