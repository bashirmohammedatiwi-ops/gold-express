import type { ShipmentTotals, StagesReport } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let region: string;
beforeAll(async () => {
  w = await createBranchWork();
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  // أرقام الشحنات بترتيب إضافتها، فالأقدم يُضاف أولاً
  const before = await w.stored();
  await set(
    before,
    `status = 'delivered', created_at = '2026-01-04 10:00+03',
     status_changed_at = '2026-01-05 10:00+03'`,
  );
  await w.create();
  await w.stored();
  const old = await w.stored();
  await set(old, "status_changed_at = now() - interval '30 hours'");
  const back = await w.create();
  await set(back, "status = 'returned', direction = 'return', status_changed_at = now()");
  const today = await w.stored();
  await set(today, "status = 'delivered', status_changed_at = now()");
});
afterAll(() => w.close());

const set = (number: string, values: string) =>
  w.owner.query(`update shipments set ${values} where number = $1`, [number]);
const report = (cookie: string, query = "") =>
  w.must<StagesReport>(cookie, "GET", `/api/reports/stages?${query}`);
const count = async (cookie: string, query: string) =>
  (await w.must<ShipmentTotals>(cookie, "GET", `/api/shipments/totals?${query}`)).count;

test("كل فرع بمراحله، والذي عنده متأخر أولاً، والمجموع مجموعها", async () => {
  const { items, total } = await report(w.cookies.admin);
  expect(items[0]).toMatchObject({ name: "البصرة", atWarehouse: 2, late: 1, delivered: 1 });
  expect(items.find(({ name }) => name === "النجف")).toMatchObject({ fresh: 1, returned: 1 });
  expect(total).toMatchObject({ fresh: 1, atWarehouse: 2, late: 1, delivered: 1, returned: 1 });
});

test("ما انتهى يُعدّ في أيامه وحدها، وكل رقم هو عدد قائمته", async () => {
  const days = { from: "2026-01-05", to: "2026-01-05" };
  const { items } = await report(w.cookies.admin, `from=${days.from}&to=${days.to}`);
  expect(items.find(({ id }) => id === w.basra.id)).toMatchObject({ delivered: 1, late: 1 });
  const here = `atBranchId=${w.basra.id}`;
  const list = (query: string) => count(w.cookies.admin, `${here}&${query}`);
  expect(await list(`deliveredFrom=${days.from}&deliveredTo=${days.to}`)).toBe(1);
  expect(await list("late=true")).toBe(1);
  expect(await list("status=at_warehouse")).toBe(2);
});

test("مدير الإقليم يقارن فروعه وحدها، ومدير الفرع يرى فرعه", async () => {
  expect((await report(region)).items.map(({ name }) => name).sort()).toEqual(["البصرة", "النجف"]);
  expect((await report(region, `branchId=${w.mosul.id}`)).items).toEqual([]);
  expect((await report(w.cookies.manager)).items.map(({ name }) => name)).toEqual(["البصرة"]);
  expect((await report(w.cookies.manager, `regionId=${w.north.id}`)).items).toEqual([]);
});

test("المندوب لا يفتحه، ومدة مقلوبة أو أطول من ربع سنة تُرفض باسم حقلها", async () => {
  const get = (cookie: string, query: string) =>
    w.call(cookie, "GET", `/api/reports/stages?${query}`);
  expect((await get(w.cookies.courier, "")).statusCode).toBe(403);
  const wrong = await get(w.cookies.admin, "from=2026-02-02&to=2026-02-01");
  expect(wrong.json().fields).toHaveProperty("to");
  const long = await get(w.cookies.admin, "from=2026-01-01&to=2026-12-01");
  expect(long.json().fields).toHaveProperty("from");
});
