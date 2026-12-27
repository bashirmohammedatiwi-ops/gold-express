import type { CourierPay, Dispatch } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
let supervisor: string;

beforeAll(async () => {
  w = await createBranchWork();
  supervisor = w.cookies.supervisor;
});
afterAll(() => w.close());

const day = inDays(0);
const plan = () =>
  w.must<Dispatch>(supervisor, "GET", `/api/dispatch?branchId=${w.basra.id}&day=${day}`);
const assign = (over: object) =>
  w.call(supervisor, "POST", "/api/dispatch/assign", {
    branchId: w.basra.id,
    day,
    areaId: w.areas.zubair,
    courierId: w.people.courier2.id,
    fromCourierId: null,
    ...over,
  });
const setUp = (courierId: string, load: number | null, areaIds: number[]) =>
  w.must(supervisor, "PUT", `/api/couriers/${courierId}/setup`, { load, areaIds });

test("الاقتراح لمن يعرف المنطقة ويتسع له، والباقي يقرره المشرف", async () => {
  const { courier, courier2 } = w.people;
  await setUp(courier.id, 2, [w.areas.ashar]);
  const ashar = [await w.stored(), await w.stored(), await w.stored()];
  await w.stored({ areaId: w.areas.zubair });
  await w.stored({ areaId: w.areas.zubair });

  const suggest = { branchId: w.basra.id, day };
  expect(await w.must(supervisor, "POST", "/api/dispatch/suggest", suggest)).toEqual({
    planned: 2,
    unplanned: 3,
  });
  const area = (await plan()).areas.find(({ areaId }) => areaId === w.areas.ashar);
  expect(area).toMatchObject({
    count: 3,
    unplanned: 1,
    planned: [{ courierId: courier.id, count: 2 }],
  });
  // من يعرفها امتلأ حمله، فالمقترح غيره وإن لم يعرفها
  expect(area?.candidates[0]?.room).toBeGreaterThan(0);
  expect(area?.candidates.at(-1)).toMatchObject({
    courierId: courier.id,
    room: 0,
    knowsArea: true,
  });

  expect((await assign({ count: 5 })).json().code).toBe("plan_changed");
  expect((await assign({})).json()).toEqual({ moved: 2 });
  const back = {
    areaId: w.areas.ashar,
    fromCourierId: courier.id,
    courierId: courier2.id,
    count: 1,
  };
  expect((await assign(back)).json()).toEqual({ moved: 1 });

  const going = await w.openSession(w.cookies.store, "go_out", { courierId: courier.id });
  const before = await w.must<object>(w.cookies.store, "GET", `/api/scan-sessions/${going}`);
  expect(before).toMatchObject({ counters: { missing: 1 } });
  for (const number of ashar) await w.scan(w.cookies.store, going, number);
  expect((await plan()).total).toBe(2);
});

test("حد نقد المندوب يخفضه مديره عن حد الفرع ولا يرفعه", async () => {
  const id = w.people.courier2.id;
  const url = `/api/couriers/${id}/pay`;
  const pay = { commission: null, takesAtClosing: true };
  const { branchCashLimit } = await w.must<CourierPay>(w.cookies.manager, "GET", url);
  const above = { ...pay, cashLimit: branchCashLimit + 1000 };
  expect((await w.call(w.cookies.manager, "PUT", url, above)).json().fields).toHaveProperty(
    "cashLimit",
  );
  expect((await w.call(supervisor, "PUT", url, { ...pay, cashLimit: 0 })).statusCode).toBe(403);

  const isFull = async () =>
    (await plan()).areas.flatMap((area) => area.candidates).find((c) => c.courierId === id)
      ?.cashFull;
  expect(await isFull()).toBe(false);
  await w.must(w.cookies.manager, "PUT", url, { ...pay, cashLimit: 0 });
  expect(await isFull()).toBe(true);
  await w.must(w.cookies.manager, "PUT", url, { ...pay, cashLimit: null });
  expect(await isFull()).toBe(false);
});

test("لا يوزع على مجاز أو من فرع آخر، ولا ليوم مضى، ولا يوزع إلا المشرف", async () => {
  await w.stored({ areaId: w.areas.zubair });
  const url = `/api/couriers/${w.people.courier2.id}/leaves`;
  await w.must(supervisor, "POST", url, { from: day, to: day, note: null });
  expect((await assign({})).json().fields).toHaveProperty("courierId");
  expect((await assign({ courierId: w.people.najafDriver.id })).statusCode).toBe(422);
  expect((await assign({ courierId: null, day: inDays(-1) })).statusCode).toBe(422);
  const query = `/api/dispatch?branchId=${w.basra.id}&day=${day}`;
  const suggest = { branchId: w.basra.id, day };
  for (const cookie of [w.cookies.store, w.cookies.admin]) {
    const res = await w.call(cookie, "POST", "/api/dispatch/suggest", suggest);
    expect(res.statusCode).toBe(403);
  }
  expect((await w.call(w.cookies.mosulManager, "GET", query)).statusCode).toBe(404);
});

test("المندوب لا تُسند إليه منطقة فرع آخر", async () => {
  const res = await w.call(supervisor, "PUT", `/api/couriers/${w.people.courier.id}/setup`, {
    load: null,
    areaIds: [w.areas.mosul],
  });
  expect(res.statusCode).toBe(422);
});

test("الاقتراح يقف قبل حد نقد المندوب، والمشرف يتجاوزه بقراره ولا يرى مبلغاً", async () => {
  const { courier } = w.people;
  await setUp(courier.id, 40, [w.areas.ashar]);
  const suggest = { branchId: w.basra.id, day };
  const ashar = async () => (await plan()).areas.find(({ areaId }) => areaId === w.areas.ashar);
  const his = async () =>
    (await ashar())?.candidates.find(({ courierId }) => courierId === courier.id);
  // معه مما سبق أقل من مئتي ألف، فتتسع له واحدة من المليونين لا اثنتان
  for (let i = 0; i < 2; i++) await w.stored({ codAmount: 2_000_000 });
  expect(await w.must(supervisor, "POST", "/api/dispatch/suggest", suggest)).toMatchObject({
    planned: 1,
  });
  expect(await his()).toMatchObject({ cashFull: true, knowsArea: true });
  expect((await ashar())?.planned).toMatchObject([{ courierId: courier.id, overCash: false }]);

  const over = await assign({ areaId: w.areas.ashar, courierId: courier.id, count: 1 });
  expect(over.json()).toEqual({ moved: 1 });
  expect((await ashar())?.planned).toMatchObject([{ courierId: courier.id, overCash: true }]);
});
