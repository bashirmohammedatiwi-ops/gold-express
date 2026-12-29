import type {
  BranchRouteList,
  ProfitReport,
  TransportReport,
  Trip,
  TripDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

let w: BranchWork;
/** منطقة في أطراف البصرة، بسعرها */
let outskirts: number;
beforeAll(async () => {
  w = await createBranchWork();
  await w.must(w.cookies.admin, "POST", "/api/prices", {
    ...{ priceListId: null, originBranchId: null, governorate: "basra", isCenter: false },
    ...{ fee: 6000, effectiveFrom: null },
  });
  const far = { governorate: "basra", name: "الفاو", isCenter: false, branchId: w.basra.id };
  outskirts = (await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/areas", far)).id;
});
afterAll(() => w.close());

const NUMBERS = {
  ...{ carriedBy: "courier", haulerName: null, driverId: null },
  ...{ costCenter: 500, costOutskirts: 750, costTrip: 10_000 },
  ...{ days: [], leavesAt: null, hours: null },
};
const way = (from: { id: number }, to: { id: number }, over: object = {}) => ({
  ...NUMBERS,
  ...{ fromBranchId: from.id, toBranchId: to.id, bothWays: false },
  ...over,
});
const add = (cookie: string, body: object) => w.call(cookie, "POST", "/api/branch-routes", body);
const routes = (cookie: string, query = "") =>
  w.must<BranchRouteList>(cookie, "GET", `/api/branch-routes${query}`);
const trip = (id: number, cookie = w.cookies.admin) =>
  w.must<TripDetail>(cookie, "GET", `/api/trips/${id}`);

const openTrip = async (from = w.najaf, to = w.basra) =>
  (
    await w.must<{ id: number }>(w.cookies.najafStore, "POST", "/api/trips", {
      ...{ fromBranchId: from.id, toBranchId: to.id, driverId: w.people.najafDriver.id },
      ...{ vehicle: null, isRelay: false },
      expectedAt: new Date(Date.now() + 3_600_000).toISOString(),
    })
  ).id;
const load = async (id: number, numbers: string[]) => {
  const loaded = await w.scanAll(w.cookies.najafStore, "load", numbers, { tripId: id }, w.najaf);
  expect(loaded.ok).toBe(true);
};
const leave = (id: number) => w.must(w.cookies.najafStore, "POST", `/api/trips/${id}/leave`);
const report = (cookie: string, query = "") =>
  w.must<TransportReport>(
    cookie,
    "GET",
    `/api/reports/transport?from=${inDays(0)}&to=${inDays(0)}${query}`,
  );

describe("المسار", () => {
  test("تضيفه الإدارة وحدها، ذهاباً ورجوعاً، ولا يُضاف مرتين", async () => {
    const both = way(w.najaf, w.basra, { bothWays: true, driverId: w.people.najafDriver.id });
    expect((await add(w.cookies.manager, both)).statusCode).toBe(403);
    expect((await add(w.cookies.admin, both)).statusCode).toBe(201);
    const { items, total } = await routes(w.cookies.admin, `?branchId=${w.najaf.id}`);
    expect(total).toBe(2);
    // مندوب الربط من فرع الانطلاق، فلا يُنسخ إلى الرجوع
    const going = items.find(({ fromBranchId }) => fromBranchId === w.najaf.id);
    const coming = items.find(({ fromBranchId }) => fromBranchId === w.basra.id);
    expect(going).toMatchObject({ driverId: w.people.najafDriver.id, costOutskirts: 750 });
    expect(coming).toMatchObject({ driverId: null, costOutskirts: 750 });

    // الرجوع مضاف، فلا يُضاف الذهاب وحده بصمت
    const again = await add(w.cookies.admin, both);
    expect(again.statusCode).toBe(409);
    expect(again.json().fields.toBranchId).toContain("مضاف");
    // طلبان معاً على مسار جديد: واحد يُحفظ
    const twice = await Promise.all(
      [1, 2].map(() => add(w.cookies.admin, way(w.najaf, w.mosul, { bothWays: true }))),
    );
    expect(twice.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  });

  test("ما لا يصح: الفرع نفسه، ومندوب من فرع آخر، وناقل بلا اسم", async () => {
    const same = await add(w.cookies.admin, way(w.basra, w.basra));
    expect(same.json().fields.toBranchId).toBeTruthy();
    const stranger = { driverId: w.people.najafDriver.id };
    const wrong = await add(w.cookies.admin, way(w.basra, w.mosul, stranger));
    expect(wrong.json().fields.driverId).toContain("هذا الفرع");
    const nameless = await add(w.cookies.admin, way(w.basra, w.mosul, { carriedBy: "bus" }));
    expect(nameless.json().fields.haulerName).toBeTruthy();
    const dear = await add(w.cookies.admin, way(w.basra, w.mosul, { costCenter: 1000.5 }));
    expect(dear.statusCode).toBe(422);
  });

  test("كل فرع يرى ما يخرج منه وما يصل إليه، والكلفة لمن يرى مال الشركة", async () => {
    const mine = await routes(w.cookies.manager);
    expect(mine.items.every((r) => [r.fromBranchId, r.toBranchId].includes(w.basra.id))).toBe(true);
    expect(mine.items[0]?.costCenter).toBe(500);
    // من يحمّل ويمسح يعرف من يحملها، ولا يعرف كم تكلّف
    const loader = await routes(w.cookies.store);
    expect(loader.items[0]).toMatchObject({ costCenter: null, costTrip: null });
    expect((await w.call(w.cookies.courier, "GET", "/api/branch-routes")).statusCode).toBe(403);
  });
});

describe("كلفة الرحلة", () => {
  let first: number;
  const routeId = async () =>
    (await routes(w.cookies.admin, `?fromBranchId=${w.najaf.id}&toBranchId=${w.basra.id}`)).items[0]
      ?.id;

  test("تُحسب من المسار عند الانطلاق حسب المنطقة، ولا يغيّرها تعديله بعدها", async () => {
    first = await openTrip();
    const center = [await w.stored({}, w.najaf), await w.stored({}, w.najaf)];
    const far = await w.stored({ areaId: outskirts }, w.najaf);
    await load(first, [...center, far]);
    expect((await trip(first)).cost).toMatchObject({ amount: null });
    const early = { cost: 1, note: "قبل أن تنطلق" };
    const asked = await w.call(w.cookies.admin, "PUT", `/api/trips/${first}/cost`, early);
    expect(asked.statusCode).toBe(409);
    await leave(first);
    const cost = { amount: 11_750, byRoute: 11_750, center: 2, outskirts: 1, note: null };
    expect(await trip(first)).toMatchObject({ carriedBy: "courier", cost });

    // رفعت الإدارة المسار وصار مع حافلة: ما خرج يبقى كما حُسب
    const raised = { ...NUMBERS, costCenter: 900, carriedBy: "bus", haulerName: "حافلات الوسط" };
    const url = `/api/branch-routes/${await routeId()}`;
    await w.must(w.cookies.admin, "PUT", url, { ...raised, isActive: true });
    expect(await trip(first)).toMatchObject({ carriedBy: "courier", cost });
    expect((await w.call(w.cookies.manager, "PUT", url, raised)).statusCode).toBe(403);
    const next = await openTrip();
    expect(await trip(next)).toMatchObject({ carriedBy: "bus", haulerName: "حافلات الوسط" });
  });

  test("الراجعة إلى تاجرها تُعدّ مركزاً، ومن نسي الانطلاق تُحسب كلفتها عند أول وصول", async () => {
    const id = await openTrip();
    const [back, far] = [
      await w.stored({ areaId: outskirts }, w.najaf),
      await w.stored({ areaId: outskirts }, w.najaf),
    ];
    await load(id, [back, far]);
    await w.owner.query("update shipments set direction = 'return' where number = $1", [back]);
    await w.scanAll(w.cookies.store, "arrive", [far], { tripId: id });
    expect(await trip(id)).toMatchObject({
      status: "arrived",
      cost: { amount: 10_000 + 900 + 750, center: 1, outskirts: 1 },
    });
  });

  test("يغيّرها مخوّل في فرع الانطلاق بسبب، ويُكتب في السجل، ولا يراها من يحمّل", async () => {
    const body = { cost: 25_000, note: "أخذت الحافلة أكثر في العيد" };
    const url = `/api/trips/${first}/cost`;
    expect((await w.call(w.cookies.najafStore, "PUT", url, body)).statusCode).toBe(403);
    // مدير البصرة يراها واصلة إليه، ولا يغيّر كلفة ما خرج من غيره
    expect((await w.call(w.cookies.manager, "PUT", url, body)).statusCode).toBe(404);
    expect((await w.call(w.cookies.admin, "PUT", url, { ...body, note: "" })).statusCode).toBe(422);
    const najafManager = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
    );
    await w.must(najafManager, "PUT", url, body);
    expect((await w.call(najafManager, "PUT", url, body)).statusCode).toBe(409);
    expect((await trip(first)).cost).toMatchObject({ amount: 25_000, byRoute: 11_750 });
    expect((await trip(first)).cost?.note).toContain("العيد");
    expect((await trip(first, w.cookies.najafStore)).cost).toBeNull();
    const { rows } = await w.owner.query(
      "select before, after from audit_log where action = 'trip.cost'",
    );
    expect(rows).toEqual([
      { before: { cost: 11_750 }, after: { cost: 25_000, reason: body.note } },
    ]);
  });

  test("القاعدة نفسها لا تقبل كلفة غير كلفة المسار بلا سبب", async () => {
    await expect(
      w.owner.query(
        "update trips set cost = 1, cost_note = null, cost_by_name = null where id = $1",
        [first],
      ),
    ).rejects.toThrow("trips_cost_reason");
  });

  test("التقرير: لكل مسار ولكل فرع، وما لا مسار له يظهر، ولا يصير ديناً", async () => {
    // مسار الموصل متوقف، فتخرج رحلته بلا كلفة
    const [toMosul] = (await routes(w.cookies.admin, `?toBranchId=${w.mosul.id}`)).items;
    await w.must(w.cookies.admin, "PUT", `/api/branch-routes/${toMosul?.id}`, {
      ...NUMBERS,
      isActive: false,
    });
    const id = await openTrip(w.najaf, w.mosul);
    await load(id, [await w.stored({ governorate: "nineveh", areaId: w.areas.mosul }, w.najaf)]);
    await leave(id);
    const { items, total, rows } = await report(w.cookies.admin);
    expect(rows).toBe(2);
    expect(items[0]).toMatchObject({
      ...{ fromBranchId: w.najaf.id, toBranchId: w.basra.id, trips: 2, shipments: 5 },
      ...{ outskirts: 2, cost: 25_000 + 11_650, changed: 1, uncosted: 0, paid: null },
    });
    expect(items[1]).toMatchObject({ toBranchId: w.mosul.id, cost: 0, uncosted: 1 });
    expect(total).toMatchObject({ trips: 3, cost: 36_650 });

    // كل رقم يفتح رحلاته
    const range = `leftFrom=${inDays(0)}&leftTo=${inDays(0)}`;
    const opened = async (query: string) =>
      (
        await w.must<{ items: Trip[] }>(w.cookies.admin, "GET", `/api/trips?${range}&${query}`)
      ).items.map((one) => one.id);
    expect(await opened("cost=none")).toEqual([id]);
    expect(await opened("cost=changed")).toEqual([first]);
    expect(await opened(`fromBranchId=${w.najaf.id}&toBranchId=${w.basra.id}`)).toHaveLength(2);

    await w.owner.query(
      `insert into expenses (branch_id, category, amount, description, status, prepared_by,
         prepared_by_name, paid_at)
       select $1, 'transport', 40000, 'حافلات', 'paid', id, full_name, now()
       from users where branch_id = $1 limit 1`,
      [w.basra.id],
    );
    const branches = await report(w.cookies.admin, "&by=branch");
    expect(branches.items.map((row) => [row.fromBranchId, row.cost, row.paid])).toEqual([
      [w.najaf.id, 36_650, 0],
      [w.basra.id, 0, 40_000],
    ]);
    // مدير البصرة: فرعه وحده. ومن لا يرى المال لا يفتحه
    expect((await report(w.cookies.manager, "&by=branch")).items).toHaveLength(1);
    expect((await w.call(w.cookies.store, "GET", "/api/reports/transport")).statusCode).toBe(403);

    // لا قيد في الدفتر عن الرحلات: ليست ديناً بين فرعين، ولا تُطرح من الربح مرتين
    const { rows: entries } = await w.owner.query("select count(*)::int as n from ledger_entries");
    expect(entries).toEqual([{ n: 0 }]);
    const profit = await w.must<ProfitReport>(
      w.cookies.admin,
      "GET",
      `/api/reports/profits?from=${inDays(0)}&to=${inDays(0)}`,
    );
    expect(profit.total.profit).toBe(0);
  });
});
