import {
  ENTRY_SOURCES,
  type EnteredReport,
  enteredList,
  type FilterValues,
  type RepeatedReport,
  repeatedList,
  type ShipmentTotals,
  STUCK_BY,
  STUCK_LABELS,
  type StuckBy,
  type StuckCounts,
  type StuckReport,
  stuckList,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

const DAYS = { from: "2026-03-02", to: "2026-03-04" };
let w: BranchWork;
let region: string;
let twice: string;

const set = (number: string, values: string) =>
  w.owner.query(`update shipments set ${values} where number = $1`, [number]);
/** يوم إضافتها في الشحنة وفي سطر دخولها معاً */
async function added(day: string, over: object = {}, values = "id = id") {
  const number = await w.create(over);
  const at = `'${day} 10:00+03'`;
  await set(number, `created_at = ${at}, ${values}`);
  await w.owner.query(
    `update shipment_entries set at = ${at} from shipments s where s.id = shipment_id and s.number = $1`,
    [number],
  );
  return number;
}
const changed = (days: number) => `status_changed_at = now() - interval '${days} days 1 hour'`;

beforeAll(async () => {
  w = await createBranchWork();
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  await added("2026-03-02", {}, `status = 'at_warehouse', holder_type = 'branch', ${changed(8)}`);
  twice = await added(
    "2026-03-02",
    {},
    `status = 'out_for_delivery', holder_type = 'courier', holder_user_id = '${w.people.courier.id}',
     holder_name = 'علي', current_branch_id = ${w.basra.id}, ${changed(4)}`,
  );
  await added("2026-03-04", { recipientPhone: "07701112233" }, "postponed_to = '2026-03-05'");
  // متجر آخر، وشحنة ملغاة، ويوم خارج التقرير: لا تُعدّ مكررة معها
  await added("2026-03-04", { merchantId: w.shop2 }, `status = 'picked_up', ${changed(15)}`);
  await added("2026-03-04", {}, "status = 'cancelled'");
  await added("2026-03-09", {}, "status = 'delivered'");
  await w.owner.query(
    `update shipment_entries set source = 'app', user_id = null from shipments s
     where s.id = shipment_id and s.merchant_id = $1`,
    [w.shop2],
  );
});
afterAll(() => w.close());

const report = <Report>(cookie: string, name: string, query: object = {}) =>
  w.must<Report>(
    cookie,
    "GET",
    `/api/reports/${name}?${new URLSearchParams(query as Record<string, string>)}`,
  );
const listed = async (cookie: string, filters: FilterValues) =>
  (
    await w.must<ShipmentTotals>(
      cookie,
      "GET",
      `/api/shipments/totals?${new URLSearchParams(filters as Record<string, string>)}`,
    )
  ).count;

test("المدخلة: كل يوم ولو بلا شحنات، ومن أين، وما لم يدخل المخزن", async () => {
  const { items, total } = await report<EnteredReport>(w.cookies.admin, "entered", DAYS);
  expect(items.map(({ key, total }) => [key, total])).toEqual([
    ["2026-03-02", 2],
    ["2026-03-03", 0],
    ["2026-03-04", 3],
  ]);
  expect(total).toMatchObject({ total: 5, staff: 4, app: 1, notStored: 2 });
});

test("المدخلة: كل رقم هو عدد قائمته، ولفرع الوصول ما أُدخل عنده فقط", async () => {
  for (const by of ["day", "who", "merchant", "branch"] as const) {
    const query = { ...DAYS, by };
    const { items } = await report<EnteredReport>(w.cookies.admin, "entered", query);
    for (const row of items) {
      const check = async (value: number, part: object) => {
        if (value === 0) return;
        const filters = enteredList(query, { key: row.key, ...part });
        expect(await listed(w.cookies.admin, filters)).toBe(value);
      };
      await check(row.total, {});
      await check(row.notStored, { notStored: true });
      for (const source of ENTRY_SOURCES) await check(row[source], { source });
    }
  }
  // خرجت كلها من النجف. البصرة تراها ولم تُدخلها
  const here = await report<EnteredReport>(w.cookies.manager, "entered", DAYS);
  expect(here.total.total).toBe(0);
  const south = await report<EnteredReport>(region, "entered", { ...DAYS, regionId: w.south.id });
  expect(south.total.total).toBe(5);
  const place = { ...DAYS, by: "day", regionId: w.south.id } as const;
  expect(await listed(region, enteredList(place, {}))).toBe(5);
});

test("من أدخلها باسمه، وما أدخله التجار صف واحد", async () => {
  const { items } = await report<EnteredReport>(w.cookies.admin, "entered", { ...DAYS, by: "who" });
  expect(items.map(({ total }) => total)).toEqual([4, 1]);
  expect(items[1]).toMatchObject({ key: null, name: "التجار" });
  expect(items[0]?.name).not.toBe("غير معروف");
});

test("لكل صف أيامه، وتاجر واحد أو موظف واحد تُفتح أيامه وحده", async () => {
  const { items } = await report<EnteredReport>(w.cookies.admin, "entered", {
    ...{ ...DAYS, by: "merchant" },
  });
  expect(items.map(({ days }) => days)).toEqual([
    [2, 0, 2],
    [0, 0, 1],
  ]);
  const who = await report<EnteredReport>(w.cookies.admin, "entered", { ...DAYS, by: "who" });
  expect(who.items.map(({ days }) => days)).toEqual([
    [2, 0, 2],
    [0, 0, 1],
  ]);
  for (const one of [{ merchantId: String(w.shop) }, { enteredBy: who.items[0]?.key ?? "" }]) {
    const alone = await report<EnteredReport>(w.cookies.admin, "entered", { ...DAYS, ...one });
    expect(alone.items.map(({ total }) => total)).toEqual([2, 0, 2]);
    const filters = enteredList({ ...DAYS, by: "day", ...one }, {});
    expect(await listed(w.cookies.admin, filters)).toBe(4);
  }
});

test("المتأخرة: كل رقم هو عدد قائمته، في كل تقسيم ونطاق", async () => {
  // الفرع والإقليم يعدّان ما عندهما الآن، كما في الرئيسية، لا ما أرسلاه وهو عند غيرهما
  for (const { cookie, ...place } of [
    { cookie: w.cookies.admin },
    { cookie: w.cookies.manager, branchId: w.basra.id },
    { cookie: region, regionId: w.south.id },
  ]) {
    for (const by of Object.keys(STUCK_BY) as StuckBy[]) {
      const { items, total } = await report<StuckReport>(cookie, "stuck", { by });
      for (const count of Object.keys(STUCK_LABELS) as (keyof StuckCounts)[]) {
        expect(await listed(cookie, stuckList({ ...place, by }, { count }))).toBe(total[count]);
        for (const row of items) {
          const filters = stuckList({ ...place, by }, { key: row.key, count });
          expect(await listed(cookie, filters)).toBe(row[count]);
        }
      }
    }
  }
  const { total } = await report<StuckReport>(w.cookies.admin, "stuck");
  expect(total).toMatchObject({ open: 4, late: 3, days3: 3, days7: 2, days14: 1, postponed: 1 });
  const byCourier = await report<StuckReport>(w.cookies.admin, "stuck", { by: "courier" });
  expect(byCourier.items.find(({ name }) => name === "علي")).toMatchObject({ late: 1 });
});

test("المكررة: الزبون نفسه من المتجر نفسه، بلا الملغى ولا متجر آخر، والهاتف مخفي", async () => {
  const found = await report<RepeatedReport>(w.cookies.admin, "repeated", DAYS);
  expect(found).toMatchObject({ rows: 1, shipments: 2 });
  expect(found.items[0]).toMatchObject({ number: twice, count: 2, open: 2, phone: "0770•••4567" });
  expect(await listed(w.cookies.admin, repeatedList(DAYS, twice))).toBe(2);
  // طرود طلب واحد ليست زبوناً تكرر
  const parcel = { codAmount: 5000, declaredValue: null, pieces: 1, description: null };
  const phone = { recipientPhone: "07709990001" };
  const order = await w.create({ ...phone, moreParcels: [parcel, parcel] });
  await w.owner.query(
    "update shipments set created_at = '2026-03-03 10:00+03' where order_number = $1",
    [order],
  );
  const same = await report<RepeatedReport>(w.cookies.admin, "repeated", DAYS);
  expect(same).toMatchObject({ rows: 1, shipments: 2 });
  expect(await listed(w.cookies.admin, { sameAs: order })).toBe(1);
  const none = await report<RepeatedReport>(w.cookies.mosulManager, "repeated", DAYS);
  expect(none).toEqual({ items: [], rows: 0, shipments: 0 });
});

test("المندوب لا يفتح أي واحد منها، ولكل منها ملف", async () => {
  for (const name of ["entered", "stuck", "repeated"]) {
    const get = (cookie: string, url: string) => w.call(cookie, "GET", url);
    expect((await get(w.cookies.courier, `/api/reports/${name}`)).statusCode).toBe(403);
    const file = await get(w.cookies.admin, `/api/exports/report-${name}?format=xlsx`);
    expect(file.statusCode).toBe(200);
  }
});
