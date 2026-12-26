import { type ApiStatus, SLOW_AFTER_MS } from "@dahab/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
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
const minutes = (from: number, to: number, counts = "100, 0, 0, false") =>
  a.b.owner.query(
    `insert into link_minutes (at, requests, failed, slow, is_late)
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
  await minutes(177, 175, "100, 10, 0, false");
  await minutes(174, 100);
  await minutes(98, 1);
  const { state, incidents, days } = await read();
  expect(state).toBe("ok");
  expect(incidents.map((one) => [one.state, lengthOf(one)])).toEqual([["down", 25]]);
  expect(days.some((day) => day.state === "down" && day.up < 100)).toBe(true);
});

test("من آخر دقائق نعرف الحال الآن، والعطل الجاري بلا نهاية", async () => {
  await minutes(60, 6);
  await minutes(5, 1, "40, 30, 0, false");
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
  const answer = (keyAuth: object | null, statusCode: number, elapsedTime = 20) =>
    counter.add({ keyAuth } as FastifyRequest, { statusCode, elapsedTime } as FastifyReply);
  for (const code of [200, 422, 500]) answer({}, code);
  answer({}, 201, SLOW_AFTER_MS + 1);
  answer(null, 401);
  answer(null, 500);
  const next = Date.now() + MINUTE;
  await counter.write(next);
  // سيرفر ثانٍ كتب الدقيقة نفسها، وما كُتب لا يُكتب مرتين
  await counter.write(next);
  await new LinkCounter(a.b.db).write(next);
  const { rows } = await a.b.owner.query(
    "select requests, failed, slow, is_late from link_minutes",
  );
  expect(rows).toEqual([{ requests: 5, failed: 2, slow: 1, is_late: false }]);
});

test("إشعار لم نرسله تأخير عندنا، وسيرفر لا يستقبل تأخير عنده", async () => {
  const { key } = await a.newKey();
  await a.b.owner.query(
    `insert into webhooks (key_id, url, secret, powers, cursor_xact)
     values ($1, 'https://shop.example', 'x', '{shipments.read}', '0')`,
    [key.id],
  );
  await a.b.owner.query(
    `insert into api_events (merchant_id, mode, type, data, created_at)
     select merchant_id, 'live', 'shipment.delivered', '{}', now() - interval '2 minutes'
     from merchant_keys where member_id = $1`,
    [key.id],
  );
  const isLate = async () => {
    await a.b.owner.query("delete from link_minutes");
    await write();
    return (await a.b.owner.query("select is_late from link_minutes")).rows[0]?.is_late;
  };
  expect(await isLate()).toBe(true);
  await a.b.owner.query("update webhooks set failures = 3");
  expect(await isLate()).toBe(false);
});
