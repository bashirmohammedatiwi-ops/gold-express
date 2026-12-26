import { type ApiStatus, EVERYONE, SLOW_AFTER_MS } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../../test/api-world.ts";
import { LinkCounter } from "./link-counter.ts";
import { readStatus } from "./link-history.ts";

let a: ApiWorld;
const MINUTE = 60_000;

beforeAll(async () => {
  a = await createApiWorld();
});
beforeEach(() => a.b.owner.query("delete from link_minutes; delete from webhooks"));
afterAll(() => a.b.close());

/** دقائق من قبل `from` دقيقة إلى قبل `to`، وما جرى في كل منها */
const minutes = (from: number, to: number, counts = "100, 0, 0, false, '{}'") =>
  a.b.owner.query(
    `insert into link_minutes (at, requests, failed, slow, is_late, failed_for)
     select date_trunc('minute', now()) - make_interval(mins => m), ${counts}
     from generate_series(${to}, ${from}) m`,
  );
const read = () => readStatus(a.b.db, "ar");
const lengthOf = ({ since, until }: ApiStatus["incidents"][number]) =>
  until === null ? null : (Date.parse(until) - Date.parse(since)) / MINUTE;
const write = () => a.b.app.background.runNow("link_minutes");

test("مفتوحة بلا مفتاح، وباللغة التي تُطلب", async () => {
  await minutes(10, 1);
  const { statusCode, json, headers } = await a.b.app.inject("/v1/status?lang=ar");
  expect(statusCode).toBe(200);
  expect(headers["cache-control"]).toContain("max-age");
  expect(json()).toMatchObject({ state: "ok", state_text: "تعمل", incidents: [] });
  expect((await a.b.app.inject("/v1/status")).json()).toMatchObject({ state_text: "Working" });
});

test("الدقائق الغائبة توقف، والمتقاربة عطل واحد، والدقيقة الواحدة لا تُذكر", async () => {
  await minutes(300, 200);
  // توقف 20 دقيقة، ثم دقيقتان سليمتان، ثم فشل 3 دقائق
  await minutes(179, 178);
  await minutes(177, 175, "100, 10, 0, false, '{1,2}'");
  await minutes(174, 100);
  await minutes(98, 1);
  const { state, incidents, days } = await read();
  expect(state).toBe("ok");
  expect(incidents.map((one) => [one.state, lengthOf(one)])).toEqual([["down", 25]]);
  expect(days.some((day) => day.state === "down" && day.up < 100)).toBe(true);
});

test("من آخر دقائق نعرف الحال الآن، والعطل الجاري بلا نهاية", async () => {
  await minutes(60, 6);
  await minutes(5, 1, "40, 30, 0, false, '{1,2}'");
  expect(await read()).toMatchObject({
    state: "down",
    incidents: [{ state: "down", until: null }],
  });
});

test("إذا سكت السيرفر فهو متوقف ولو كان آخر ما كتبه سليماً", async () => {
  await minutes(60, 10);
  expect(await read()).toMatchObject({
    state: "down",
    incidents: [{ state: "down", until: null }],
  });
});

test("أول يوم بلا تاريخ قبله ليس عطلاً", async () => {
  expect(await read()).toMatchObject({ incidents: [], days: [{ up: 100 }] });
});

test("نعدّ أجوبة أصحاب المفاتيح وما فشلنا فيه، ولا نعدّ الغرباء", async () => {
  const counter = new LinkCounter(a.b.db);
  const answer = (accountId: number | null, status: number, ms = 20) =>
    counter.add({ accountId, status, ms });
  for (const code of [200, 422, 500]) answer(7, code);
  answer(7, 201, SLOW_AFTER_MS + 1);
  answer(null, 401);
  answer(null, 500);
  const next = Date.now() + MINUTE;
  await counter.write(next);
  // سيرفر ثانٍ كتب الدقيقة نفسها، وما كُتب لا يُكتب مرتين
  await counter.write(next);
  const second = new LinkCounter(a.b.db);
  for (const accountId of [9, 7, 8]) {
    second.add({ accountId, status: 500, ms: SLOW_AFTER_MS + 1 });
  }
  await second.write(next);
  const { rows } = await a.b.owner.query("select * from link_minutes");
  expect(rows).toMatchObject([
    { requests: 8, failed: 5, failed_for: [EVERYONE, 7], slow: 4, slow_for: [7, 8] },
  ]);
});

/** تاجر آخر له مفتاح، فالعطل لا يُعرف من حساب واحد */
const otherKey = async (): Promise<number> => {
  const { rows } = await a.b.owner.query(
    `with shop as (
       insert into merchants (name, phone, branch_id)
         select 'متجر آخر', '07805555555', branch_id from merchants limit 1 returning id),
     worker as (
       insert into merchant_members
           (merchant_id, full_name, job, powers, all_stores, discount_per_shipment, discount_per_day)
         select id, 'مفتاح', 'store_manager', '{}', true, 0, 0 from shop returning id, merchant_id)
     insert into merchant_keys (member_id, merchant_id, name, mode, work, key_hash, tail, addresses)
       select id, merchant_id, 'مفتاح', 'live', 'store', 'other', '', '{}' from worker
       returning member_id as id`,
  );
  return rows[0].id;
};

test("إشعارات لحسابين لم نرسلها تأخير عندنا، وسيرفر لا يستقبل تأخير عنده", async () => {
  const keys = [(await a.newKey()).key.id, await otherKey()];
  await a.b.owner.query(
    `insert into webhooks (key_id, url, secret, powers, cursor_xact)
     select id, 'https://shop.example', 'x', '{shipments.read}', '0' from unnest($1::int[]) id`,
    [keys],
  );
  await a.b.owner.query(
    `insert into api_events (merchant_id, mode, type, data, created_at)
     select merchant_id, 'live', 'shipment.delivered', '{}', now() - interval '2 minutes'
     from merchant_keys where member_id = any ($1)`,
    [keys],
  );
  const isLate = async () => {
    await a.b.owner.query("delete from link_minutes");
    await write();
    return (await a.b.owner.query("select is_late from link_minutes")).rows[0]?.is_late;
  };
  expect(await isLate()).toBe(true);
  await a.b.owner.query("update webhooks set failures = 3 where key_id = $1", [keys[0]]);
  expect(await isLate()).toBe(false);
});
