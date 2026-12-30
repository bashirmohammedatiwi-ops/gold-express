import { COUNTED_SHIPMENTS, type ShipmentList, type ShipmentTotals } from "@dahab/shared";
import { and } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { countCash, deliverBy } from "../../../test/money.ts";
import { actorOf, type Person } from "../../../test/world.ts";
import { shipments } from "../../db/schema/index.ts";
import { numbersOfDays } from "./shipment-filters.ts";
import { ShipmentReader } from "./shipment-reader.service.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const listed = async (query: string, cookie = w.cookies.admin): Promise<string[]> =>
  (await w.must<ShipmentList>(cookie, "GET", `/api/shipments?${query}`)).items.map((s) => s.number);
const totals = (query: string, cookie = w.cookies.admin) =>
  w.must<ShipmentTotals>(cookie, "GET", `/api/shipments/totals?${query}`);
const set = (number: string, values: string) =>
  w.owner.query(`update shipments set ${values} where number = $1`, [number]);

describe("الأيام بتوقيت بغداد", () => {
  let beforeMidnight: string;
  let afterMidnight: string;
  let nextDay: string;
  beforeAll(async () => {
    [beforeMidnight, afterMidnight, nextDay] = [
      await w.create(),
      await w.create(),
      await w.create(),
    ];
    await set(beforeMidnight, "created_at = '2026-01-10 23:50+03'");
    await set(afterMidnight, "created_at = '2026-01-11 00:10+03'");
    await set(nextDay, "created_at = '2026-01-12 00:00+03'");
  });

  test("اليوم الأخير داخل، ومنتصف الليل يفصل بين يومين", async () => {
    expect(await listed("createdFrom=2026-01-11&createdTo=2026-01-11")).toEqual([afterMidnight]);
    expect(await listed("createdTo=2026-01-10")).toEqual([beforeMidnight]);
    expect(await listed("createdFrom=2026-01-10&createdTo=2026-01-12")).toEqual([
      nextDay,
      afterMidnight,
      beforeMidnight,
    ]);
    expect(await listed("createdFrom=2026-01-12")).toContain(nextDay);
  });

  test("من لا يرى إلا فرعه يجد أيامه، ولا يجد أيام غيره", async () => {
    const day = "createdFrom=2026-01-11&createdTo=2026-01-11";
    expect(await listed(day, w.cookies.manager)).toEqual([afterMidnight]);
    expect(await listed(day, w.cookies.mosulManager)).toEqual([]);
  });

  test("شحنة بدأ حفظها قبل منتصف الليل وأخذت رقماً بعد التي تليها لا تسقط", async () => {
    // أُعطيت الأولى رقمها بعد الثانية مع أن وقتها أسبق
    const [second, first] = [await w.create(), await w.create()];
    await set(second, "created_at = '2026-02-02 00:00:05+03'");
    await set(first, "created_at = '2026-02-01 23:59:58+03'");
    expect(await listed("createdFrom=2026-02-01&createdTo=2026-02-01")).toEqual([first]);
    expect(await listed("createdFrom=2026-02-02&createdTo=2026-02-02")).toEqual([second]);
  });

  test("يوم التسليم غير يوم الإنشاء، ولا يدخله ما لم يُسلَّم", async () => {
    const [number, moved] = [await w.create(), await w.create()];
    const created = "created_at = '2026-03-01 10:00+03'";
    await set(
      number,
      `${created}, status = 'delivered', status_changed_at = '2026-03-05 23:59+03'`,
    );
    await set(moved, `${created}, status_changed_at = '2026-03-05 11:00+03'`);
    const day = "deliveredFrom=2026-03-05&deliveredTo=2026-03-05";
    expect(await listed(day)).toEqual([number]);
    expect(await listed(`${day}&createdFrom=2026-03-02`)).toEqual([]);
    expect(await listed("deliveredTo=2026-03-04")).toEqual([]);
  });

  test("يوم قديم لا يمر على ما جاء بعده", async () => {
    // نسأل حدود الأرقام نفسها، لا كم صفاً قُرئ: أي فهرس تختاره القاعدة يتغير مع إحصاءاتها
    const day = async (at: string) => {
      const number = await w.create();
      await set(number, `created_at = '${at} 12:00+03'`);
      return number;
    };
    await day("2025-06-01");
    const wantedOne = await day("2025-06-11");
    await day("2025-06-20");
    await w.create();
    await w.db.asSystem(async (tx) => {
      const days = { createdFrom: "2025-06-11", createdTo: "2025-06-11" };
      const inBounds = await tx
        .select({ number: shipments.number })
        .from(shipments)
        .where(and(...(await numbersOfDays(tx, days))));
      expect(inBounds).toEqual([{ number: wantedOne }]);
    });
  });
});

describe("ما بها", () => {
  const has = async (number: string, query: string, cookie?: string) =>
    (await listed(`q=${number}&${query}`, cookie)).includes(number);

  test("الوجهة والمصدر والمحافظة", async () => {
    const number = await w.create();
    expect(await has(number, `fromBranchId=${w.najaf.id}&toBranchId=${w.basra.id}`)).toBe(true);
    expect(await has(number, `fromBranchId=${w.basra.id}`)).toBe(false);
    expect(await has(number, `toBranchId=${w.najaf.id}`)).toBe(false);
    expect(await has(number, "governorate=basra")).toBe(true);
    expect(await has(number, "governorate=nineveh")).toBe(false);
  });

  test("دخلت مخزن فرع تبقى معروفة بعد خروجها، ولمن يراها وحده", async () => {
    const number = await w.create();
    const passed = `passedBranchId=${w.najaf.id}`;
    expect(await has(number, passed)).toBe(false);
    await w.mustAct(w.cookies.najafStore, number, "warehouse_in");
    await set(number, `current_branch_id = ${w.basra.id}`);
    expect(await has(number, passed)).toBe(true);
    expect(await has(number, `passedBranchId=${w.basra.id}`)).toBe(false);
    expect(await listed(passed, w.cookies.manager)).toEqual([number]);
    expect(await listed(passed, w.cookies.mosulManager)).toEqual([]);
  });

  test("ما دخل المخزن مرتين يظهر مرة، والأحدث أولاً، ومعه فلتر آخر وفي المجموع", async () => {
    const [first, second] = [await w.create(), await w.create()];
    for (const number of [first, second])
      await w.mustAct(w.cookies.najafStore, number, "warehouse_in");
    const { rowCount } = await w.owner.query(
      `insert into shipment_events (shipment_id, type, status, branch_id)
       select e.shipment_id, 'back_to_warehouse', e.status, e.branch_id
       from shipment_events e join shipments s on s.id = e.shipment_id
       where s.number = $1 and e.type = 'warehouse_in'`,
      [first],
    );
    expect(rowCount).toBe(1);
    const passed = `passedBranchId=${w.najaf.id}`;
    const all = await listed(passed);
    expect(all.slice(0, 2)).toEqual([second, first]);
    expect(new Set(all).size).toBe(all.length);
    expect((await totals(passed)).count).toBe(all.length);
    await set(first, "status = 'cancelled'");
    expect(await listed(`${passed}&status=cancelled`)).toEqual([first]);
    expect((await listed(passed, w.cookies.manager)).slice(0, 2)).toEqual([second, first]);
  });

  test("مؤجلة: موعد فات، أو اليوم، أو بعده. وما انتهى لا موعد له", async () => {
    const number = await w.stored();
    const when = async (days: number) => {
      await set(number, `postponed_to = '${inDays(days)}'`);
      const found = await Promise.all(
        ["past", "today", "later"].map((value) => has(number, `postponed=${value}`)),
      );
      return found.map(Number).join("");
    };
    expect(await when(-1)).toBe("100");
    expect(await when(0)).toBe("010");
    expect(await when(1)).toBe("001");
    await set(number, "status = 'delivered'");
    expect(await when(0)).toBe("000");
    expect(await has(number, "open=true")).toBe(false);
  });

  test("بلا حركة، وعدد المحاولات، والسبب", async () => {
    const number = await w.stored();
    await set(
      number,
      "status_changed_at = now() - interval '73 hours', attempts = 2, failure_reason = 'no_answer'",
    );
    expect(await has(number, "idleDays=3")).toBe(true);
    expect(await has(number, "idleDays=4")).toBe(false);
    expect(await has(number, "minAttempts=2&reason=no_answer")).toBe(true);
    expect(await has(number, "minAttempts=3")).toBe(false);
    expect(await has(number, "reason=refused")).toBe(false);
  });

  test("قيمة خاطئة في الرابط تُرفض ولا تُهمل", async () => {
    for (const query of [
      "createdFrom=2026-02-30",
      "idleDays=0",
      "minAmount=-1",
      "reason=x",
      "withCourierHours=0",
    ]) {
      const res = await w.call(w.cookies.admin, "GET", `/api/shipments?${query}`);
      expect(res.statusCode, query).toBe(422);
    }
  });

  test("محرف لا تقبله القاعدة يُنظف من الفلتر، ولا يُسقط القائمة", async () => {
    for (const path of ["/api/shipments", "/api/shipments/totals"]) {
      const res = await w.call(w.cookies.admin, "GET", `${path}?sameAs=1000000008%00`);
      expect(res.statusCode, path).toBe(200);
    }
  });
});

describe("المبلغ والمجموع", () => {
  test("المدى يشمل طرفيه، والمجموع مجموع ما في القائمة", async () => {
    const numbers = [];
    for (const codAmount of [610_000, 620_000, 630_000]) {
      numbers.unshift(await w.create({ codAmount }));
    }
    expect(await listed("minAmount=610000&maxAmount=620000")).toEqual(numbers.slice(1));
    const found = { count: 3, isMore: false, amount: 1_860_000, hidden: 0 };
    expect(await totals("minAmount=610000")).toEqual(found);
    expect(await totals("minAmount=610000", w.cookies.manager)).toEqual(found);
    expect((await totals("minAmount=610000", w.cookies.mosulManager)).count).toBe(0);
  });

  test("من يعدّ النقد لا يعرف بالفلتر ولا بالمجموع مبلغاً لم يُعدّ", async () => {
    const recipientPhone = "07707770557";
    const number = await w.stored({ codAmount: 71_000, recipientPhone });
    await deliverBy(w, w.people.courier, w.cookies.courier, number, 71_000);
    const visible = await w.stored({ recipientPhone, codAmount: 53_000 });
    const other = await w.stored(
      { recipientPhone, codAmount: 62_000, governorate: "nineveh", areaId: w.areas.mosul },
      w.mosul,
    );
    const byPhone = `q=${recipientPhone}`;
    const north = { count: 1, isMore: false, amount: 62_000, hidden: 0 };
    expect(await listed(byPhone, w.cookies.mosulManager)).toEqual([other]);
    expect(await totals(byPhone, w.cookies.mosulManager)).toEqual(north);
    expect(await listed(byPhone, w.cookies.witness)).toEqual([visible, number]);
    expect(await totals(byPhone, w.cookies.witness)).toEqual({
      count: 2,
      isMore: false,
      amount: 53_000,
      hidden: 1,
    });
    expect(await totals(`${byPhone}&minAmount=1`, w.cookies.witness)).toEqual({
      count: 1,
      isMore: false,
      amount: 53_000,
      hidden: 0,
    });
    expect(await totals(byPhone)).toEqual({
      count: 3,
      isMore: false,
      amount: 186_000,
      hidden: 0,
    });
    const reader = new ShipmentReader(w.db);
    const region = actorOf("region_manager", w.people.courier.id, {
      scope: "region",
      regionId: w.north.id,
    });
    expect(await reader.totals(region, { q: recipientPhone })).toEqual(north);
    const elsewhere = actorOf("hq_admin", w.people.courier.id, {
      scope: "company",
      elsewhere: ["cash.receive"],
    });
    expect(await reader.totals(elsewhere, { q: recipientPhone })).toEqual({
      count: 3,
      isMore: false,
      amount: 115_000,
      hidden: 1,
    });
    const range = "minAmount=71000&maxAmount=71000";
    expect(await listed(range)).toEqual([number]);
    expect(await listed(range, w.cookies.witness)).toEqual([]);
    expect(await totals(`q=${number}`, w.cookies.witness)).toEqual({
      ...{ count: 1, isMore: false, amount: 0, hidden: 1 },
    });
    await countCash(w, w.people.courier, w.cookies.courier);
    expect(await listed(range, w.cookies.witness)).toEqual([number]);
    expect(await totals(byPhone, w.cookies.witness)).toEqual({
      count: 2,
      isMore: false,
      amount: 124_000,
      hidden: 0,
    });
    expect((await totals(`q=${number}`, w.cookies.witness)).amount).toBe(71_000);
  });
});

test("كل من يبحث يقرأ أسماء الفروع كلها، فتفهم جملته «الموصل» ولو كان في فرع آخر", async () => {
  const { admin, witness, mosulManager } = w.cookies;
  for (const cookie of [admin, witness, mosulManager]) {
    const names = await w.must<{ name: string }[]>(cookie, "GET", "/api/branch-names");
    expect(names.map(({ name }) => name)).toEqual(expect.arrayContaining(["النجف", "الموصل"]));
  }
});

test("طال بقاؤها مع المندوب: من ساعة خروجها ولو نُقلت بعده، والرقم في جدوله يفتح ما عدّه", async () => {
  const { courier, courier2 } = w.people;
  await w.passDays(1);
  const [long, recent, back] = [await w.stored(), await w.stored(), await w.stored()];
  await w.goOut(courier, long, recent, back);
  const hoursAgo = (hours: number) => `went_out_at = now() - interval '${hours} hours'`;
  await set(long, hoursAgo(73));
  await set(recent, hoursAgo(71));
  await set(back, hoursAgo(90));
  await w.accept(courier);
  await w.mustAct(w.cookies.witness, back, "fail_attempt", {
    ...{ courierId: courier.id, reason: "refused" },
  });
  await w.mustAct(w.cookies.store, back, "back_to_warehouse");
  expect(await listed("withCourierHours=72")).toEqual([long]);
  const isCounted = async (person: Person) => {
    const { heldLong, longHours } = await w.rowOf(person);
    const opened = await listed(`withCourierHours=${longHours}&courierId=${person.id}`);
    expect(opened).toHaveLength(heldLong);
    return heldLong;
  };
  expect(await isCounted(courier)).toBe(1);
  expect(await isCounted(courier2)).toBe(0);
  await w.scanAll(w.cookies.store, "hand_over", [long], { courierId: courier2.id });
  expect(await isCounted(courier2)).toBe(1);
  expect(await isCounted(courier)).toBe(0);
  expect(await listed("withCourierHours=72", w.cookies.mosulManager)).toEqual([]);
});

test("ملف البحث باسم متجر مع فلتر يصل كاملاً ولو زاد على ما يعدّه المجموع", async () => {
  const many = COUNTED_SHIPMENTS + 5;
  const recipientPhone = "07707770558";
  const mosul = await w.stored(
    { recipientPhone, governorate: "nineveh", areaId: w.areas.mosul, codAmount: 67_000 },
    w.mosul,
  );
  const number = await w.stored({ recipientPhone });
  await w.owner.query(
    `insert into shipments overriding system value
     select r.* from shipments s, generate_series(1, $2::int) n,
       jsonb_populate_record(null::shipments, to_jsonb(s) || jsonb_build_object('id', 1000000 + n,
         'number', 'many' || n, 'tracking_token', 'many' || n,
         'created_at', case when n <= 2 then '2020-02-29 12:00+03'
                            when n <= $3::int then '2020-03-01 12:00+03'
                            when n = $3::int + 1 then '2020-03-02 12:00+03'
                            else '2020-03-03 12:00+03' end)) r
     where s.number = $1`,
    [number, many, COUNTED_SHIPMENTS],
  );
  const exact = "createdFrom=2020-02-29&createdTo=2020-03-01";
  const above = "createdFrom=2020-02-29&createdTo=2020-03-02";
  const expected = {
    count: COUNTED_SHIPMENTS,
    isMore: false,
    amount: COUNTED_SHIPMENTS * 50_000,
    hidden: 0,
  };
  expect(await totals(exact)).toEqual(expected);
  expect(await totals(exact, w.cookies.manager)).toEqual(expected);
  expect(await totals(above, w.cookies.manager)).toEqual({
    ...expected,
    isMore: true,
    amount: null,
  });
  expect(await totals(above, w.cookies.mosulManager)).toEqual({
    count: 0,
    amount: 0,
    isMore: false,
    hidden: 0,
  });
  const { rows } = await w.owner.query<{ name: string }>(
    "select m.name from merchants m join shipments s on s.merchant_id = m.id where s.number = $1",
    [number],
  );
  const admin = actorOf("hq_admin", w.people.courier.id, { scope: "company" });
  const query = { q: rows[0]?.name, status: "at_warehouse" as const };
  const reader = new ShipmentReader(w.db);
  const { items } = await reader.list(admin, query, many * 2);
  expect(items.length).toBeGreaterThanOrEqual(many);

  // لا تطابق اليوم إلا أقدم شحنتين، وبينهما وبين آخر القائمة أكثر من حدّ العد.
  const name = rows[0]?.name;
  if (!name) throw new Error("missing merchant");
  for (const q of [name, recipientPhone]) {
    const day = "2020-02-29";
    const filters = { q, createdFrom: day, createdTo: day };
    const search = `q=${encodeURIComponent(q)}&createdFrom=${day}&createdTo=${day}`;
    const both = { count: 2, amount: 100_000, hidden: 0, isMore: false };
    expect(await reader.totals(admin, filters)).toEqual(both);
    expect(await totals(search, w.cookies.manager)).toEqual(both);
    expect(await listed(search, w.cookies.manager)).toEqual(["many2", "many1"]);
    expect(await listed(search, w.cookies.mosulManager)).toEqual([]);
    const first = await reader.list(admin, filters, 1);
    expect(first.items.map((item) => item.number)).toEqual(["many2"]);
    expect(first.nextCursor).toBe(1_000_002);
    if (first.nextCursor === null) throw new Error("missing cursor");
    const last = await reader.list(admin, { ...filters, cursor: first.nextCursor }, 1);
    expect(last.items.map((item) => item.number)).toEqual(["many1"]);
    expect(last.nextCursor).toBeNull();
  }
  // لا تحجب شحنات البصرة الأحدث شحنة الموصل الوحيدة عند البحث بالهاتف وحده.
  expect(await listed(`q=${recipientPhone}`, w.cookies.mosulManager)).toEqual([mosul]);
  expect(await totals(`q=${recipientPhone}`, w.cookies.mosulManager)).toEqual({
    count: 1,
    amount: 67_000,
    hidden: 0,
    isMore: false,
  });
});
