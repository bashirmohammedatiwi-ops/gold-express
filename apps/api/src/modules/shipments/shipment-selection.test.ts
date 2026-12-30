import { MOST_BULK, type ShipmentSelection, shipmentNumber } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";

let work: BranchWork;
let cookie: string;
let expectedUserId: string;
let stored: string;
let fresh: string;
let away: string;
const missing = shipmentNumber(80_000_000);
const path = "/api/shipments/selection";

beforeAll(async () => {
  work = await createBranchWork();
  const writer = await work.addPerson("data_entry", "branch", { branchId: work.basra.id });
  expectedUserId = writer.id;
  cookie = await work.signIn(writer);
  stored = await work.stored({ reference: "BAS-107" });
  fresh = await work.create({ merchantId: work.shop2 });
  away = await work.create({ governorate: "nineveh", areaId: work.areas.mosul });
});
afterAll(() => work.close());

const choose = (numbers: string[], filters = "") =>
  work.must<ShipmentSelection>(cookie, "POST", path + filters, { expectedUserId, numbers });

test("يرجع الأرقام المتاحة بالترتيب مرة واحدة، ولا يميز شحنة خارج النطاق من رقم غير موجود", async () => {
  expect(await choose([fresh, stored, fresh, away, missing])).toEqual({ numbers: [fresh, stored] });
  expect(await choose([stored, fresh])).toEqual({ numbers: [stored, fresh] });
  expect(await choose([away])).toEqual({ numbers: [] });
  expect(await choose([missing])).toEqual({ numbers: [] });
  const admin = work.cookies.admin;
  const me = await work.must<{ user: { id: string } }>(admin, "GET", "/api/auth/me");
  expect(
    await work.must(admin, "POST", path, { expectedUserId: me.user.id, numbers: [away] }),
  ).toEqual({ numbers: [away] });
});

test("تسري فلاتر القائمة والبحث قبل الاختيار ولا يقيّدها مؤشر صفحة معروضة", async () => {
  const numbers = [away, fresh, stored];
  expect(await choose(numbers, "?open=true&status=at_warehouse")).toEqual({ numbers: [stored] });
  expect(await choose(numbers, "?q=BAS-107")).toEqual({ numbers: [stored] });
  expect(await choose(numbers, "?q=BAS-107&status=new")).toEqual({ numbers: [] });
  expect(await choose(numbers, "?q=07701234567&cursor=1")).toEqual({ numbers: [fresh, stored] });
  expect(await choose(numbers, `?q=${encodeURIComponent("ليان")}`)).toEqual({ numbers: [stored] });
  expect(await choose(numbers, "?createdTo=2000-01-01")).toEqual({ numbers: [] });
  expect(await choose(numbers, "?governorate=nineveh")).toEqual({ numbers: [] });
});

test("لا تُقبل هوية مختلفة أو صلاحيات غير كافية", async () => {
  const body = { numbers: [fresh], expectedUserId: work.people.courier.id };
  expect((await work.call(work.cookies.courier, "POST", path, body)).statusCode).toBe(403);
  const switched = await work.call(cookie, "POST", path, body);
  expect(switched.statusCode).toBe(409);
  expect(switched.json()).toMatchObject({ code: "work_changed" });
  expect((await work.call(cookie, "POST", path, { numbers: [fresh] })).statusCode).toBe(422);
});

test("الحد قبل حذف التكرار، ولا يقبل أرقاماً تالفة أو هواتف", async () => {
  const full = Array.from({ length: MOST_BULK }, () => stored);
  expect(await choose(full)).toEqual({ numbers: [stored] });
  for (const numbers of [[], [...full, fresh], ["07701234567"], ["0".repeat(41)], ["خطأ"]]) {
    const res = await work.call(cookie, "POST", path, { numbers, expectedUserId });
    expect(res.statusCode).toBe(422);
  }
});

test("تصل المئة كاملة حتى مع بحث له نتائج أحدث من الأرقام المطلوبة", async () => {
  const wanted: string[] = [];
  for (let i = 0; i < MOST_BULK; i++) {
    wanted.push(await work.create({ recipientPhone: "07702000011" }));
  }
  // أحدث تطابق ليس ضمن الأرقام التي لصقها الموظف.
  await work.create({ recipientPhone: "07702000011" });
  expect(await choose(wanted, "?q=07702000011&status=new")).toEqual({ numbers: wanted });
});
