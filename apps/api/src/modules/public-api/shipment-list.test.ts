import type { ApiCounts, ApiErrorBody, ApiShipment, ApiShipmentList } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";

let a: ApiWorld;
let live: string;
let trial: string;
beforeAll(async () => {
  a = await createApiWorld();
  live = (await a.newKey()).secret;
  trial = (await a.newKey({ mode: "test" })).secret;
});
afterAll(() => a.b.close());

const make = async (key: string, over: object = {}) => {
  const { status, body } = await a.call<ApiShipment>("POST", "shipments", a.order(over), key);
  expect(status).toBe(201);
  return body.number;
};
const list = async (query: string, key: string) => {
  const { status, body } = await a.call<ApiShipmentList>(
    "GET",
    `shipments${query}`,
    undefined,
    key,
  );
  expect(status).toBe(200);
  return { next: body.next, numbers: body.items.map(({ number }) => number) };
};
const counts = async (query: string, key: string) =>
  (await a.call<ApiCounts>("GET", `shipments/counts${query}`, undefined, key)).body;
const codeOf = async (query: string, key = live) => {
  const { status, body } = await a.call<ApiErrorBody>("GET", `shipments${query}`, undefined, key);
  return [status, body.error.code, body.error.fields[0]?.field];
};

describe.each(["live", "test"] as const)("قائمة الشحنات بمفتاح %s", (mode) => {
  let key: string;
  let numbers: string[];
  beforeAll(async () => {
    key = mode === "live" ? live : trial;
    numbers = [
      await make(key, { phone: "07711111111", reference: `${mode}-1` }),
      await make(key, { phone: "07722222222", phone2: "07711111111" }),
      await make(key),
    ];
    await a.call("POST", `shipments/${numbers[2]}/cancel`, {}, key);
  });

  test("الأحدث أولاً، صفحة بعد صفحة، ولا تتكرر شحنة ولا تضيع", async () => {
    const first = await list("?limit=2", key);
    expect(first.numbers).toEqual([numbers[2], numbers[1]]);
    // ما أُنشئ بين الصفحتين لا يزيح ما بعدهما
    const late = await make(key);
    const second = await list(`?limit=2&cursor=${first.next}`, key);
    expect(second).toEqual({ numbers: [numbers[0]], next: null });
    await a.call("POST", `shipments/${late}/cancel`, {}, key);
  });

  test("برقم الطلب، وبأي رقم للزبون كما يُكتب، وبالحالة", async () => {
    expect((await list(`?reference=${mode}-1`, key)).numbers).toEqual([numbers[0]]);
    expect((await list("?phone=%2B964%20771%20111%201111", key)).numbers).toEqual([
      ...[numbers[1], numbers[0]],
    ]);
    expect((await list("?phone=07711111111&status=cancelled", key)).numbers).toEqual([]);
    expect((await list("?status=cancelled,lost", key)).numbers).toContain(numbers[2]);
    expect((await list("?status=new", key)).numbers).toEqual([numbers[1], numbers[0]]);
  });

  test("بأيام بغداد، والعدد من الأيام نفسها", async () => {
    const table = mode === "live" ? "shipments" : "test_shipments";
    // العاشرة ليلاً بتوقيت غرينتش هي اليوم التالي في بغداد
    const old = "2026-10-09T22:00:00Z";
    await a.b.owner.query(`update ${table} set created_at = $1 where number = $2`, [
      ...[old, numbers[0]],
    ]);
    const on = (day: string) => `?created_from=${day}&created_to=${day}`;
    expect((await list(on("2026-10-10"), key)).numbers).toEqual([numbers[0]]);
    expect((await list(on("2026-10-09"), key)).numbers).toEqual([]);
    expect(await counts(on("2026-10-10"), key)).toMatchObject({ total: 1, statuses: { new: 1 } });
    const now = await counts("", key);
    expect(now).toMatchObject({ returning: 0, statuses: { new: 1, cancelled: 2, lost: 0 } });
    expect(now.total).toBe(3);
  });
});

test("الخطأ برمزه واسم حقله", async () => {
  expect(await codeOf("?phone=12")).toEqual([422, "invalid_phone", "phone"]);
  expect(await codeOf("?status=new,sold")).toEqual([422, "invalid", "status"]);
  expect(await codeOf("?limit=500")).toEqual([422, "out_of_range", "limit"]);
  expect(await codeOf("?created_from=2026-02-02&created_to=2026-02-01")).toEqual([
    ...[422, "invalid", "created_to"],
  ]);
  expect(await codeOf("/counts?created_from=2026-01-01&created_to=2026-04-04")).toEqual([
    ...[422, "period_too_long", "created_from"],
  ]);
  expect(await codeOf("/counts?created_to=2026-13-40")).toEqual([422, "invalid", "created_to"]);
  expect((await counts("?created_from=2026-01-01&created_to=2026-04-03", trial)).total).toBe(0);
});

test("مفتاح متجر يرى شحنات متجره وحدها، ولا يسأل عن متجر غيره", async () => {
  const { b } = a;
  const store = async (name: string) =>
    (
      await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${b.shop}/stores`, {
        ...{ name, branchId: b.najaf.id, address: null },
      })
    ).id;
  const [one, two] = [await store("الكرادة"), await store("المنصور")];
  const { secret } = await a.newKey({ storeIds: [two] });
  const his = await make(secret);
  const other = await make(live, { store_id: one });
  expect((await list("", secret)).numbers).toEqual([his]);
  expect(await counts("", secret)).toMatchObject({ total: 1 });
  expect((await list(`?store_id=${one}`, live)).numbers).toEqual([other]);
  expect(await codeOf(`?store_id=${one}`, secret)).toEqual([422, "unknown_store", "store_id"]);
  expect(await codeOf(`/counts?store_id=${one}`, secret)).toEqual([
    ...[422, "unknown_store", "store_id"],
  ]);
  // تاجر آخر لا يُرى ولو عُرف رقم زبونه
  const theirs = await b.create({ merchantId: b.shop2, recipientPhone: "07755555555" });
  expect((await list("?phone=07755555555", live)).numbers).toEqual([]);
  expect(theirs).toBeTruthy();
});

test("مفتاح المحاسبة لا يقرأ الشحنات", async () => {
  const { secret } = await a.newKey({ work: "accounts" });
  expect((await codeOf("", secret))[1]).toBe("key_not_allowed");
  expect((await codeOf("/counts", secret))[1]).toBe("key_not_allowed");
});
