import {
  type FilterValues,
  OUTCOME_CODES,
  OUTCOMES_BY,
  type OutcomesBy,
  type OutcomesReport,
  outcomesList,
  type ShipmentTotals,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

const DAYS = { from: "2026-03-02", to: "2026-03-04" };
const BASES = ["created", "stored", "out", "ended"] as const;

let w: BranchWork;
let region: string;
const set = (number: string, values: string) =>
  w.owner.query(`update shipments set ${values} where number = $1`, [number]);
/** أُضيفت في يومها، ودخلت المخزن وخرجت وانتهت في أيام بعده */
async function past(day: string, values: string, over: object = {}, storedAt?: string) {
  const number = await w.create(over);
  await set(number, `created_at = '${day} 10:00+03', ${values}`);
  if (storedAt) {
    await w.owner.query(
      "insert into store_entries select id, $2 from shipments where number = $1 on conflict (shipment_id) do update set at = $2",
      [number, `${storedAt} 12:00+03`],
    );
  }
  return number;
}

beforeAll(async () => {
  w = await createBranchWork();
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.north.id }));
  const { courier, courier2 } = w.people;
  const with1 = `courier_id = '${courier.id}', courier_name = 'علي'`;
  const with2 = `courier_id = '${courier2.id}', courier_name = 'حسن'`;
  const at = (column: string, day: string) => `${column} = '${day} 11:00+03'`;
  // قبل الأيام بزمن طويل، ودخلت المخزن وسُلّمت فيها
  await past(
    "2026-01-10",
    `status = 'delivered', ${with1}, ${at("went_out_at", "2026-03-03")}, ${at("status_changed_at", "2026-03-03")}`,
    {},
    "2026-03-02",
  );
  await past(
    "2026-03-02",
    `status = 'partially_delivered', ${with1}, ${at("went_out_at", "2026-03-04")}, ${at("status_changed_at", "2026-03-04")}`,
    {},
    "2026-03-03",
  );
  await past(
    "2026-03-02",
    `status = 'returned', direction = 'return', ${with2}, ${at("went_out_at", "2026-03-03")}, ${at("status_changed_at", "2026-03-09")}`,
    { merchantId: w.shop2 },
    "2026-03-02",
  );
  await past(
    "2026-03-03",
    `status = 'at_warehouse', direction = 'return', ${with2}, ${at("went_out_at", "2026-03-04")}`,
    {},
    "2026-03-03",
  );
  await past(
    "2026-03-03",
    `status = 'out_for_delivery', holder_type = 'courier', holder_user_id = '${courier.id}',
     ${with1}, ${at("went_out_at", "2026-03-04")}, ${at("attempt_failed_at", "2026-03-04")}`,
    {},
    "2026-03-03",
  );
  await past("2026-03-04", at("status_changed_at", "2026-03-04"));
  await past("2026-03-04", `status = 'cancelled', ${at("status_changed_at", "2026-03-04")}`, {
    areaId: w.areas.mosul,
    governorate: "nineveh",
  });
});
afterAll(() => w.close());

const report = (cookie: string, query: Record<string, string | number>) =>
  w.must<OutcomesReport>(
    cookie,
    "GET",
    `/api/reports/outcomes?${new URLSearchParams({ ...DAYS, ...query } as Record<string, string>)}`,
  );
const listed = async (cookie: string, filters: FilterValues) =>
  (
    await w.must<ShipmentTotals>(
      cookie,
      "GET",
      `/api/shipments/totals?${new URLSearchParams(filters as Record<string, string>)}`,
    )
  ).count;

test("كل شحنة في عمود واحد، فمجموع الأعمدة كل الشحنات. والجزئي وما تعذّر وحدهما", async () => {
  const { total } = await report(w.cookies.admin, {});
  expect(total).toEqual({
    ...{ total: 6, delivered: 0, partial: 1, returned: 1, returning: 1 },
    ...{ failed: 1, waiting: 1, dropped: 1 },
  });
});

test("الشحنة نفسها تقع في يوم آخر مع كل أساس، وما أُضيف قبل شهرين ودخل الآن يُعدّ", async () => {
  const totals = await Promise.all(
    BASES.map(async (basis) => (await report(w.cookies.admin, { basis })).total),
  );
  expect(totals.map(({ total }) => total)).toEqual([6, 5, 5, 2]);
  expect(totals.map(({ delivered }) => delivered)).toEqual([0, 1, 1, 1]);
  // ما أُلغي يوم 4 لم ينته بتسليم ولا رجوع
  expect(totals[3]).toMatchObject({ partial: 1, dropped: 0 });
});

test.each(BASES)("بأساس %s: كل رقم هو عدد القائمة التي يفتحها، في كل تقسيم", async (basis) => {
  for (const cookie of [w.cookies.admin, w.cookies.mosulManager, region]) {
    for (const by of Object.keys(OUTCOMES_BY) as OutcomesBy[]) {
      const { items, total } = await report(cookie, { basis, by });
      const query = { ...DAYS, basis, by };
      expect(total.total).toBe(await listed(cookie, outcomesList(query, {})));
      for (const row of items) {
        expect(row.total).toBe(await listed(cookie, outcomesList(query, { key: row.key })));
        for (const outcome of OUTCOME_CODES) {
          if (row[outcome] === 0) continue;
          const filters = outcomesList(query, { key: row.key, outcome });
          expect(await listed(cookie, filters)).toBe(row[outcome]);
        }
      }
    }
  }
});

test("الأسماء من الشحنات نفسها، وما بلا متجر أو مندوب صف وحده", async () => {
  const names = async (by: OutcomesBy) =>
    (await report(w.cookies.admin, { by })).items.map(({ name }) => name).sort();
  expect(await names("merchant")).toEqual(["دار الأناقة", "متجر ليان"]);
  expect(await names("store")).toEqual(["تجار بلا متاجر"]);
  expect(await names("courier")).toEqual(["حسن", "علي", "لم يخرج بها مندوب"]);
  expect(await names("toBranch")).toEqual(["البصرة", "الموصل"]);
  expect(await names("governorate")).toEqual(["البصرة", "نينوى"]);
});

test("المكان: ما خرج منه أو يصل إليه. ومن خارج نطاقه لا يرى شيئاً منه", async () => {
  expect((await report(w.cookies.admin, { branchId: w.mosul.id })).total.total).toBe(1);
  expect((await report(w.cookies.admin, { regionId: w.north.id })).total.total).toBe(1);
  expect((await report(w.cookies.mosulManager, {})).total.total).toBe(1);
  expect((await report(region, { regionId: w.south.id })).total.total).toBe(0);
  const query = { ...DAYS, basis: "created", by: "governorate", regionId: w.north.id } as const;
  expect(await listed(w.cookies.admin, outcomesList(query, {}))).toBe(1);
});

test("الترتيب على كل الصفوف، والصفحة التالية فارغة حين تنتهي", async () => {
  const first = async (sort: string) =>
    (await report(w.cookies.admin, { by: "courier", sort })).items[0]?.name;
  expect(await first("returned")).toBe("حسن");
  expect(await first("failed")).toBe("علي");
  const next = await report(w.cookies.admin, { by: "courier", page: 2 });
  expect(next).toMatchObject({ items: [], rows: 3, total: { total: 6 } });
});

test("المندوب لا يفتحه، وأساس غير معروف يُرفض", async () => {
  const get = (cookie: string, query = "") =>
    w.call(cookie, "GET", `/api/reports/outcomes?${query}`);
  expect((await get(w.cookies.courier)).statusCode).toBe(403);
  expect((await get(w.cookies.admin, "basis=paid")).statusCode).toBe(422);
});
