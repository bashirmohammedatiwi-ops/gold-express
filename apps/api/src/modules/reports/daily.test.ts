import { attemptSuccess, type DailyReport, type Overview, todayProgress } from "@dahab/shared";
import readXlsx from "read-excel-file/node";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let w: BranchWork;
let region: string;
beforeAll(async () => {
  w = await createBranchWork();
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
  await w.owner.query(
    `insert into branch_days
    (day, branch_id, created, out_for_delivery, delivered_of_out, delivered, forced, failed, returned, collected)
    values ('2024-02-28',$1,9,4,3,1,1,1,1,50000),
           ('2024-03-01',$1,0,0,0,2,0,0,0,42000),
           ('2024-02-28',$2,8,0,0,0,0,0,0,0),
           ('2024-02-28',$3,6,0,0,0,0,0,0,0)`,
    [w.basra.id, w.najaf.id, w.mosul.id],
  );
});
afterAll(() => w.close());

const days = "from=2024-02-28&to=2024-03-01";
const report = (cookie: string, filter = "") =>
  w.must<DailyReport>(cookie, "GET", `/api/reports/daily?${days}${filter}`);

test("الأيام تشمل اليوم الخالي، وأرقام يوم الخروج غير يوم نجاح المحاولة", async () => {
  const { items, total } = await report(w.cookies.manager);
  expect(items.map((r) => r.day)).toEqual(["2024-03-01", "2024-02-29", "2024-02-28"]);
  expect(items[1]).toMatchObject({ created: 0, outForDelivery: 0, delivered: 0, returned: 0 });
  expect(total).toEqual({
    created: 9,
    outForDelivery: 4,
    deliveredOfOut: 3,
    delivered: 3,
    forced: 1,
    failed: 1,
    returned: 1,
  });
  expect(attemptSuccess(total)).toBe(0.75);
  expect(todayProgress(total)).toBe(0.75);
  for (const { day, ...values } of items) {
    const overview = await w.must<Overview>(w.cookies.manager, "GET", `/api/overview?day=${day}`);
    expect(overview.flow).toMatchObject(values);
    expect(values).not.toHaveProperty("collected");
  }
});

test("التجميع على مستوى الشركة والإقليم والفرع يلتزم بالنطاق ولو اختير فرع آخر", async () => {
  expect((await report(w.cookies.admin)).total.created).toBe(23);
  expect((await report(region)).total.created).toBe(17);
  expect((await report(region, `&branchId=${w.mosul.id}`)).total.created).toBe(0);
  expect((await report(w.cookies.manager, `&regionId=${w.north.id}`)).total.created).toBe(0);
  expect((await report(w.cookies.admin, `&branchId=${w.najaf.id}`)).total.created).toBe(8);
});

test("ملف الفرع يحسب النسب من مجموع المحاولات ولا يضم النقد أو بيانات فرع آخر", async () => {
  const file = await w.call(
    w.cookies.manager,
    "GET",
    `/api/exports/report-daily?format=xlsx&${days}`,
  );
  expect(file.statusCode).toBe(200);
  const [sheet] = await readXlsx(file.rawPayload);
  expect(sheet?.data.find((row) => row[0] === "المجموع")).toEqual([
    "المجموع",
    9,
    4,
    3,
    "75%",
    3,
    1,
    1,
    1,
    "75%",
  ]);
  expect(sheet?.data.flat()).not.toContain(50000);
});

test("يتبع المحاولة الفعلية ثم التسليم ثم التصحيح في فرع التوصيل وحده", async () => {
  const current = async (cookie: string) =>
    (await w.must<DailyReport>(cookie, "GET", "/api/reports/daily?from=today&to=today")).total;
  const number = await w.stored();
  await w.goOut(w.people.courier, number);
  await w.accept(w.people.courier);
  await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
  expect(await current(w.cookies.manager)).toMatchObject({
    created: 0,
    outForDelivery: 1,
    failed: 1,
    delivered: 0,
  });
  await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
  expect(await current(w.cookies.manager)).toMatchObject({
    failed: 0,
    delivered: 1,
    deliveredOfOut: 1,
  });
  expect(await current(w.cookies.najafStore)).toMatchObject({ created: 1, delivered: 0 });
  await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "سُلّمت شحنة أخرى" });
  expect(await current(w.cookies.manager)).toMatchObject({
    failed: 0,
    delivered: 0,
    deliveredOfOut: 0,
  });
});

test("قيد المدة والصلاحية ينطبق على التقرير وملفه", async () => {
  for (const path of ["/api/reports/daily?", "/api/exports/report-daily?format=xlsx&"]) {
    expect((await w.call(w.cookies.courier, "GET", path + days)).statusCode).toBe(403);
    expect(
      (await w.call(w.cookies.admin, "GET", `${path}from=2024-01-01&to=2024-12-31`)).statusCode,
    ).toBe(422);
    expect((await w.call(w.cookies.admin, "GET", path + days)).statusCode).toBe(200);
  }
});
