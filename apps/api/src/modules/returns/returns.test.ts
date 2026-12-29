import type {
  Handover,
  ReturnCounts,
  ReturnGroup,
  ReturnList,
  ReturnRow,
  ShipmentSummary,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";

type Branch = { id: number };
interface Listed {
  items: ReturnRow[];
  nextCursor: string | null;
}

let w: BranchWork;
let najafStore: string;
let store: string;
beforeAll(async () => {
  w = await createBranchWork();
  ({ najafStore, store } = w.cookies);
});
afterAll(() => w.close());
beforeEach(async () => {
  await w.owner.query("update shipments set direction = 'forward', bag_id = null");
});

/** راجع في مخزن فرع. تجار الاختبار كلهم في النجف */
async function returned(branch: Branch, over: object = {}): Promise<string> {
  const number = await w.stored(over, branch as typeof w.basra);
  await w.owner.query("update shipments set direction = 'return' where number = $1", [number]);
  return number;
}
const counts = (cookie: string, { id }: Branch) =>
  w.must<ReturnCounts>(cookie, "GET", `/api/return-counts?branchId=${id}`);
const listed = (cookie: string, { id }: Branch, list: ReturnList, more = "") =>
  w.must<Listed>(cookie, "GET", `/api/returns?branchId=${id}&list=${list}${more}`);
const numbers = async (cookie: string, branch: Branch, list: ReturnList, more = "") =>
  (await listed(cookie, branch, list, more)).items.map(({ number }) => number).sort();
const groups = (cookie: string, { id }: Branch, list: ReturnList) =>
  w.must<ReturnGroup[]>(cookie, "GET", `/api/return-groups?branchId=${id}&list=${list}`);
const stages = async (cookie: string, branch: Branch, list: ReturnList) =>
  Object.fromEntries(
    (await listed(cookie, branch, list)).items.map(({ number, stage }) => [number, stage]),
  );

async function tripTo(numbersOf: string[]): Promise<number> {
  const { id } = await w.must<{ id: number }>(store, "POST", "/api/trips", {
    fromBranchId: w.basra.id,
    toBranchId: w.najaf.id,
    driverId: w.people.courier.id,
    vehicle: null,
    expectedAt: `${inDays(1)}T10:00:00+03:00`,
    isRelay: false,
  });
  if (numbersOf.length > 0) {
    expect((await w.scanAll(store, "load", numbersOf, { tripId: id })).ok).toBe(true);
  }
  return id;
}

test("الراجع من مخزن فرع آخر حتى يد تاجره: كل قائمة تعدّ ما فيها بالضبط", async () => {
  const [ready, reported, bagged] = [
    await returned(w.basra),
    await returned(w.basra),
    await returned(w.basra),
  ];
  const own = await returned(w.najaf);
  await w.mustAct(store, reported, "report_missing", { note: "ليست على الرف" });
  const bag = await w.must<{ id: number; code: string }>(store, "POST", "/api/bags", {
    fromBranchId: w.basra.id,
    toBranchId: w.najaf.id,
  });
  await w.scanAll(store, "bag", [bagged], { bagId: bag.id });

  const here = [ready, reported, bagged].sort();
  expect(await counts(store, w.basra)).toEqual({
    in_store: 3,
    of_branches: 3,
    to_branches: 1,
    from_branches: 0,
    to_merchants: 0,
  });
  expect(await numbers(store, w.basra, "of_branches")).toEqual(here);
  expect(await numbers(store, w.basra, "to_branches")).toEqual([ready]);
  expect(await stages(store, w.basra, "in_store")).toEqual({
    [ready]: "on_shelf",
    [reported]: "missing",
    [bagged]: "in_open_bag",
  });
  // عند فرع التاجر: الثلاث لم تصل بعد، وواحدة على رفه
  expect(await counts(najafStore, w.najaf)).toEqual({
    in_store: 1,
    of_branches: 0,
    to_branches: 0,
    from_branches: 0,
    to_merchants: 4,
  });
  expect((await stages(najafStore, w.najaf, "to_merchants"))[ready]).toBe("other_store");

  const trip = await tripTo([ready]);
  expect(await numbers(store, w.basra, "to_branches")).toEqual([]);
  const coming = await listed(najafStore, w.najaf, "from_branches");
  expect(coming.items).toEqual([
    expect.objectContaining({ number: ready, stage: "on_trip", tripId: trip }),
  ]);
  expect(await groups(najafStore, w.najaf, "from_branches")).toEqual([
    expect.objectContaining({ kind: "arrive", subjectId: String(trip), count: 1, waiting: 1 }),
  ]);

  await w.must(store, "POST", `/api/trips/${trip}/leave`);
  await w.scanAll(najafStore, "arrive", [ready], { tripId: trip }, w.najaf);
  expect(await counts(najafStore, w.najaf)).toMatchObject({ in_store: 2, from_branches: 0 });
  expect(await numbers(najafStore, w.najaf, "in_store")).toEqual([own, ready].sort());

  // خرجت إلى تاجرها: ليست على الرف، وتبقى فيما لم يستلمه حتى يؤكدها
  const giving = await w.openSession(najafStore, "to_merchant", { merchantId: w.shop }, w.najaf);
  await w.scan(najafStore, giving, ready);
  expect(await numbers(najafStore, w.najaf, "in_store")).toEqual([own]);
  expect((await stages(najafStore, w.najaf, "to_merchants"))[ready]).toBe("with_merchant");
  const [file] = (
    await w.must<{ items: Handover[] }>(
      najafStore,
      "GET",
      `/api/handovers?kind=return&merchantId=${w.shop}&branchId=${w.najaf.id}`,
    )
  ).items;
  await w.must(najafStore, "POST", `/api/scan-sessions/${giving}/close`, {
    ...{ reportMissing: false, note: null },
  });
  await w.must(najafStore, "POST", `/api/handovers/${file?.id}/without-app`, {
    receiverName: "أبو علي",
  });
  expect(await numbers(najafStore, w.najaf, "to_merchants")).not.toContain(ready);
});

describe("الخطوة التالية", () => {
  test("لكل تاجر وكل فرع ما يُمسح له الآن، والأكثر أولاً، ومعه رحلته المفتوحة", async () => {
    await returned(w.najaf);
    await returned(w.najaf, { merchantId: w.shop2 });
    await returned(w.najaf, { merchantId: w.shop2 });
    const ours = await groups(najafStore, w.najaf, "in_store");
    expect(ours.map(({ kind, subjectId, waiting }) => ({ kind, subjectId, waiting }))).toEqual([
      { kind: "to_merchant", subjectId: String(w.shop2), waiting: 2 },
      { kind: "to_merchant", subjectId: String(w.shop), waiting: 1 },
    ]);
    expect(await numbers(najafStore, w.najaf, "in_store", `&merchantId=${w.shop2}`)).toHaveLength(
      2,
    );

    await returned(w.basra);
    const [closed] = await groups(store, w.basra, "to_branches");
    expect(closed).toMatchObject({ kind: "load", toBranchId: w.najaf.id, subjectId: null });
    const trip = await tripTo([]);
    const [open] = await groups(store, w.basra, "to_branches");
    expect(open).toMatchObject({ subjectId: String(trip), count: 1, waiting: 1 });
  });

  test("ما لا يُمسح الآن يُعدّ ولا يُطلب", async () => {
    const lost = await returned(w.basra);
    await w.mustAct(store, lost, "report_missing", { note: "ليست هنا" });
    const [group] = await groups(store, w.basra, "of_branches");
    expect(group).toMatchObject({ count: 1, waiting: 0 });
    expect(await groups(store, w.basra, "to_branches")).toEqual([]);
  });
});

test("كلي وجزئي: ما رجع كله، وما رجع قسم منه بعد تسليم الباقي", async () => {
  const [whole, part] = [await returned(w.basra), await returned(w.basra)];
  await w.owner.query(
    `update shipments set split_from_id = (select id from shipments where number = $1)
     where number = $2`,
    [whole, part],
  );
  expect(await numbers(store, w.basra, "in_store", "&size=whole")).toEqual([whole]);
  expect(await numbers(store, w.basra, "in_store", "&size=part")).toEqual([part]);
});

test("الأطول انتظاراً أولاً، والدفعة الثانية تكمل بلا تكرار ولو تساوت الأوقات", async () => {
  const all = await Promise.all(Array.from({ length: 53 }, () => returned(w.basra)));
  await w.owner.query("update shipments set status_changed_at = now() where number = any($1)", [
    all,
  ]);
  const oldest = all[40] ?? "";
  await w.owner.query(
    "update shipments set status_changed_at = now() - interval '5 days' where number = $1",
    [oldest],
  );
  const first = await listed(store, w.basra, "in_store");
  expect(first.items).toHaveLength(50);
  expect(first.items[0]?.number).toBe(oldest);
  const rest = await listed(store, w.basra, "in_store", `&cursor=${first.nextCursor}`);
  expect(rest.nextCursor).toBeNull();
  const seen = [...first.items, ...rest.items].map(({ number }) => number);
  expect(new Set(seen)).toEqual(new Set(all));
});

test("فرع آخر لا يقرأ راجع هذا الفرع، ومن لا يعمل في فرع لا يقرأ شيئاً", async () => {
  await returned(w.basra);
  const { mosulManager, courier } = w.cookies;
  for (const path of ["return-counts?", "returns?list=in_store&", "return-groups?list=in_store&"]) {
    const url = `/api/${path}branchId=${w.basra.id}`;
    expect((await w.call(mosulManager, "GET", url)).statusCode, path).toBe(404);
    expect((await w.call(courier, "GET", url)).statusCode, path).toBe(403);
  }
  // العدد نفسه في مركز الشحنات، فلا رقمان لشيء واحد
  const found = await w.must<{ items: ShipmentSummary[] }>(
    store,
    "GET",
    `/api/shipments?atBranchId=${w.basra.id}&direction=return&status=at_warehouse`,
  );
  expect(found.items).toHaveLength((await counts(store, w.basra)).in_store);
});

test("تتطابق مجموعات الراجع وأعدادها مع النوع عبر المخزن والرحلة وفرع التاجر", async () => {
  const whole = await returned(w.basra);
  const part = await returned(w.basra);
  await w.owner.query(
    "update shipments set split_from_id=(select id from shipments where number=$1) where number=$2",
    [whole, part],
  );
  await w.mustAct(store, whole, "report_missing", { note: "ليست على الرف" });
  const check = async (
    cookie: string,
    branch: Branch,
    list: ReturnList,
    size: "part" | "whole",
    expected: string[],
    waiting: number,
  ) => {
    const params = `branchId=${branch.id}&size=${size}`;
    const counts = await w.must<ReturnCounts>(cookie, "GET", `/api/return-counts?${params}`);
    const groups = await w.must<ReturnGroup[]>(
      cookie,
      "GET",
      `/api/return-groups?${params}&list=${list}`,
    );
    expect(await numbers(cookie, branch, list, `&size=${size}`)).toEqual(expected);
    expect(counts[list]).toBe(expected.length);
    expect(groups).toHaveLength(expected.length);
    if (expected.length) expect(groups[0]).toMatchObject({ count: 1, waiting });
  };
  expect(await groups(store, w.basra, "in_store")).toMatchObject([{ count: 2, waiting: 1 }]);
  await check(store, w.basra, "in_store", "whole", [whole], 0);
  await check(store, w.basra, "of_branches", "part", [part], 1);
  await check(store, w.basra, "to_branches", "whole", [], 0);
  await check(store, w.basra, "to_branches", "part", [part], 1);
  await check(najafStore, w.najaf, "to_merchants", "part", [part], 0);
  await tripTo([part]);
  await check(najafStore, w.najaf, "from_branches", "part", [part], 1);
  await check(najafStore, w.najaf, "from_branches", "whole", [], 0);
  await check(store, w.basra, "of_branches", "part", [], 0);
});

test("رحلتان مفتوحتان إلى الوجهة نفسها لا تضاعفان عدد الراجع", async () => {
  await returned(w.basra);
  const first = await tripTo([]);
  const second = await tripTo([]);
  await w.owner.query("update trips set expected_at=$1 where id=any($2)", [
    `${inDays(1)}T09:00:00+03:00`,
    [first, second],
  ]);
  expect(await groups(store, w.basra, "to_branches")).toMatchObject([
    { count: 1, waiting: 1, toBranchId: w.najaf.id, subjectId: String(first) },
  ]);
});

test("التاجر في فرعين لا يدخل راجع متجره الآخر في مجموعة التسليم المحلي", async () => {
  const local = await returned(w.najaf);
  const other = await returned(w.najaf);
  await w.owner.query("update shipments set origin_branch_id=$1 where number=$2", [
    w.basra.id,
    other,
  ]);
  const rows = await groups(najafStore, w.najaf, "in_store");
  expect(rows).toHaveLength(2);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        kind: "to_merchant",
        subjectId: String(w.shop),
        count: 1,
        waiting: 1,
      }),
      expect.objectContaining({ kind: "load", toBranchId: w.basra.id, count: 1, waiting: 1 }),
    ]),
  );
  expect(await numbers(najafStore, w.najaf, "in_store", `&merchantId=${w.shop}`)).toEqual([local]);
  expect(await numbers(najafStore, w.najaf, "in_store", `&toBranchId=${w.basra.id}`)).toEqual([
    other,
  ]);
  expect(await numbers(najafStore, w.najaf, "of_branches", `&merchantId=${w.shop}`)).toEqual([
    other,
  ]);
});
