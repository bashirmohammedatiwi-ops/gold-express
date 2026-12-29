/** ما يناديه تطبيق المندوب ولم يمر به اختبار قسمه. الجدول كله في docs/phone-apps-api.md */
import { randomUUID } from "node:crypto";
import type { Handover, NoticeList, OwnHandoverWork } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;
/** مندوب النجف، يستلم من التاجر */
let driver: string;

const bell = (action: "GET" | "POST", path: string, payload?: object) =>
  b.must<{ unread: number }>(driver, action, `/api/courier-app/notices/${path}`, payload);

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
  driver = await b.signIn(b.people.najafDriver);
});
afterAll(() => b.close());

test("جرس المندوب: يعدّ ما لم يقرأه، ويقرأ واحداً ثم الباقي", async () => {
  await b.owner.query(
    `insert into notices (user_id, kind, about, data)
     select $1, 'report_answer', n::text, '{}' from generate_series(1, 3) n`,
    [b.people.najafDriver.id],
  );
  const { items } = await b.must<NoticeList>(driver, "GET", "/api/courier-app/notices");
  expect(items).toHaveLength(3);
  expect(await bell("GET", "unread")).toEqual({ unread: 3 });
  const read = (at: number, andOlder: boolean) =>
    bell("POST", "read", { id: items[at]?.id, andOlder });
  expect(await read(0, false)).toEqual({ unread: 2 });
  expect(await read(1, true)).toEqual({ unread: 0 });
  expect(await bell("GET", "unread")).toEqual({ unread: 0 });
});

test("هاتف المندوب يستلم التنبيه، ولا يستلمه بعد أن يوقفه", async () => {
  const kept = async () =>
    (await b.owner.query("select token from push_devices where session_id is not null")).rows;
  const token = `phone-${randomUUID()}`;
  await b.must(driver, "PUT", "/api/courier-app/push-device", { token, platform: "android" });
  expect(await kept()).toEqual([{ token }]);
  await b.must(driver, "DELETE", "/api/courier-app/push-device");
  expect(await kept()).toEqual([]);
});

test("تغليف ضعيف لم يُحسم أمره: يتركها المندوب عند التاجر، ويكمل العدد بغيرها", async () => {
  const [weak, good] = [await m.create(), await m.create()];
  const { id } = await b.must<{ id: number }>(driver, "POST", "/api/handovers", {
    ...{ merchantId: b.shop, storeId: null },
  });
  const step = (name: string, payload: object) =>
    b.must<Handover>(driver, "POST", `/api/handovers/${id}/${name}`, payload);
  await step("items", { code: weak });
  await step("packing", { number: weak, photoId: randomUUID() });
  const packing = async () =>
    (await m.owner.must<OwnHandoverWork>("GET", "handover-work")).packing.length;
  expect(await packing()).toBe(1);

  await step("leave", { number: weak });
  // لا يُسأل عنها التاجر بعدها، ولا تدخل العدد
  expect(await packing()).toBe(0);
  const counted = await step("items", { code: good });
  expect(counted.items.map(({ number }) => number)).toEqual([good]);
  expect((await b.get(weak)).status).toBe("new");
  const again = await b.call(driver, "POST", `/api/handovers/${id}/leave`, { number: weak });
  expect([again.statusCode, again.json().code]).toEqual([409, "not_aside"]);
});
