import { createHmac, randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { ApiEvent, ApiEvents, ApiShipment, KeyLog, NewKey, Webhook } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";
import type { Tx } from "../../db/client.ts";
import { trainingInbox } from "../../lib/training-inbox.ts";
import { WebhookSender } from "./sender.ts";

let a: ApiWorld;
let b: BranchWork;
let live: NewKey;
let trial: NewKey;
let secret: string;

/** سيرفر التاجر: يحفظ ما وصله، ويجيب بما يُطلب منه */
interface Received {
  headers: http.IncomingHttpHeaders;
  body: string;
  event: ApiEvent;
}
const received: Received[] = [];
let answer: (event: ApiEvent) => number = () => 200;
const shopServer = http.createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const event = JSON.parse(body) as ApiEvent;
  received.push({ headers: request.headers, body, event });
  response.writeHead(answer(event)).end();
});
const address = () => `http://localhost:${(shopServer.address() as AddressInfo).port}/hook`;

/**
 * الحدث لا يُقرأ وفي السيرفر كتابة أقدم منه لم تنتهِ، ولو في قاعدة أخرى: اختبارات المتصفح بجانبنا
 * تؤخره لحظة. في العمل يصل في الدورة التالية، وهنا ننتظرها قبل أن نقرأ
 */
const settled = () =>
  vi.waitFor(
    async () => {
      const { rows } = await b.owner.query(
        "select coalesce(max(xact) < pg_snapshot_xmin(pg_current_snapshot()), true) as ok from api_events",
      );
      expect(rows[0].ok).toBe(true);
    },
    { timeout: 10_000, interval: 20 },
  );
const send = async () => {
  await settled();
  await b.app.background.runNow("webhooks");
};
const types = () => received.map(({ event }) => event.type);
const path = (key: NewKey, rest: string) => `keys/${key.key.id}/${rest}`;
const hook = () => a.owner.must<Webhook>("GET", path(live, "webhook"));
/** كأن وقت المحاولة التالية جاء */
const passWait = () =>
  Promise.all([
    b.owner.query("update webhooks set wait_until = null"),
    b.owner.query("update webhook_deliveries set next_at = now() where status = 'waiting'"),
  ]);
const eventsNow = async (query = "", key = live.secret) =>
  (await a.call<ApiEvents>("GET", `events${query}`, undefined, key)).body;
const events = async (query?: string, key?: string) => {
  await settled();
  return eventsNow(query, key);
};

beforeAll(async () => {
  await new Promise<void>((ready) => shopServer.listen(0, "localhost", ready));
  a = await createApiWorld();
  ({ b } = a);
  live = await a.newKey();
  trial = await a.newKey({ mode: "test", name: "تجربة" });
  ({ secret } = await a.owner.must<{ secret: string }>("PUT", path(live, "webhook"), {
    url: address(),
  }));
});
afterAll(async () => {
  shopServer.close();
  await b.close();
});
beforeEach(async () => {
  await send();
  answer = () => 200;
  received.length = 0;
});

describe("ما يصل نظام التاجر", () => {
  test("كل حركة في رحلة الشحنة مرة واحدة، بلا هاتف ولا عنوان", async () => {
    const number = await b.stored({ reference: "A-1" });
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    await b.mustAct(b.cookies.courier, number, "deliver");
    await send();
    expect(types()).toEqual(["shipment.out_for_delivery", "shipment.failed", "shipment.delivered"]);
    const [out, failed] = received;
    expect(failed?.event.data).toEqual({
      ...{ number, reference: "A-1", store_id: null, status: "out_for_delivery" },
      ...{ status_text: "لم تُسلَّم: لا يرد", is_returning: false, cod_amount: 50_000 },
      ...{ failure_reason: "no_answer", failure_text: "لا يرد", postponed_to: null, part_of: null },
    });
    expect(out?.body).not.toContain("0770");
    await send();
    expect(received).toHaveLength(3);
  });

  test("التوقيع يطابق معيار Standard Webhooks", async () => {
    await a.owner.must("POST", path(live, "webhook/ping"));
    await send();
    const [first] = received;
    const { "webhook-id": id, "webhook-timestamp": at } = first?.headers ?? {};
    const mac = createHmac("sha256", Buffer.from(secret.slice("whsec_".length), "base64"))
      .update(`${id}.${at}.${first?.body}`)
      .digest("base64");
    expect(first?.headers["webhook-signature"]).toBe(`v1,${mac}`);
    expect(id).toBe(`evt_${first?.event.id}`);
    expect(Math.abs(Number(at) - Date.now() / 1000)).toBeLessThan(60);
  });

  test("تبديل السر: يوم كامل بالتوقيعين", async () => {
    const fresh = await a.owner.must<{ secret: string }>("POST", path(live, "webhook/secret"), {});
    expect(fresh.secret).not.toBe(secret);
    await a.owner.must("POST", path(live, "webhook/ping"));
    await send();
    expect(String(received[0]?.headers["webhook-signature"]).split(" ")).toHaveLength(2);
    await b.owner.query("update webhooks set old_ends_at = now() - interval '1 minute'");
    await a.owner.must("POST", path(live, "webhook/ping"));
    await send();
    expect(String(received[1]?.headers["webhook-signature"]).split(" ")).toHaveLength(1);
  });

  test("سر عرفه غيره: لا نوقع بالقديم بعدها", async () => {
    await a.owner.must("POST", path(live, "webhook/secret"), { isExposed: true });
    await a.owner.must("POST", path(live, "webhook/ping"));
    await send();
    expect(String(received[0]?.headers["webhook-signature"]).split(" ")).toHaveLength(1);
  });

  test("من نسخة التدريب لا يخرج إشعار، ويظهر في رسائلها", async () => {
    await a.owner.must("POST", path(live, "webhook/ping"));
    const sender = new WebhookSender(b.db, { ...b.config, TRAINING: true });
    await sender.tick((error) => {
      throw error;
    });
    await sender.idle();
    expect(received).toEqual([]);
    expect(trainingInbox.read()[0]?.text).toContain('"type":"ping"');
  });

  test("تغيير قيمة أو عنوان خبر، والنقل بين مخازننا ليس خبراً", async () => {
    const number = await b.create();
    await b.must(b.cookies.admin, "PATCH", `/api/shipments/${number}`, { codAmount: 40_000 });
    await b.mustAct(b.cookies.najafStore, number, "warehouse_in");
    await send();
    expect(types()).toEqual(["shipment.updated", "shipment.picked_up"]);
  });

  test("طلب مبلغ آخر، ثم نتيجته", async () => {
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.must(b.cookies.courier, "POST", `/api/shipments/${number}/amounts`, {
      ...{ requestId: randomUUID(), amount: 45_000, reason: "agreed_less", note: null },
    });
    const [ask] = await a.owner.must<{ id: number }[]>("GET", "amounts");
    await a.owner.must("POST", `amounts/${ask?.id}/answer`, { answer: "approve" });
    await send();
    expect(types()).toEqual(
      expect.arrayContaining(["approval.requested", "shipment.updated", "approval.ended"]),
    );
    const find = (type: string) => received.find(({ event }) => event.type === type)?.event.data;
    expect(find("approval.requested")).toMatchObject({
      ...{ number, cod_amount: 50_000, new_amount: 45_000, status: "waiting" },
    });
    expect(find("approval.ended")).toMatchObject({ number, status: "approved" });
  });

  test("رد على مشكلة في شحنة. والشكوى على شخص لا تخرج إلى نظام", async () => {
    const number = await b.stored();
    const ask = (over: object) =>
      a.owner.must("POST", "tickets", {
        ...{ requestId: randomUUID(), problem: "late", number, payoutId: null, isCourier: false },
        ...{ text: "أين هي؟", photoIds: [], ...over },
      });
    await ask({});
    await ask({ problem: "person", number: null, isCourier: true });
    const { rows } = await b.owner.query("select id from tickets order by id desc limit 2");
    for (const { id } of rows) {
      await b.owner.query(
        "insert into ticket_events (ticket_id, kind, note) values ($1, 'reply', 'في الطريق')",
        [id],
      );
    }
    await send();
    const said = received.filter(({ event }) => event.type === "case.updated");
    expect(said.map(({ event }) => event.data)).toEqual([
      expect.objectContaining({ number, change: "replied" }),
    ]);
    expect(said[0]?.body).not.toContain("في الطريق");
  });

  test("الكشف لمن فُتح له المال وحده", async () => {
    const books = await a.newKey({ work: "accounts", name: "محاسبة" });
    await b.owner.query(
      `insert into payouts (merchant_id, merchant_name, branch_id, status, method, amount,
         line_count, due_at, prepared_by, prepared_by_name)
       values ($1, 'متجر', $2, 'reviewed', 'cash', 90000, 2, now(), $3, 'x')`,
      [b.shop, b.najaf.id, b.people.courier.id],
    );
    await b.owner.query("update payouts set status = 'approved'");
    await b.owner.query("update payouts set amount = 70000");
    await b.owner.query("update payouts set status = 'out'");
    // عاد من الطريق إلى الصندوق: لم يتغير عند التاجر شيء
    await b.owner.query("update payouts set status = 'approved'");
    await b.owner.query("update payouts set status = 'cancelled', amount = 0");
    // بديل يُكتب معتمداً من أوله
    const { rows } = await b.owner.query<{ id: number; replaces: number }>(
      `insert into payouts (merchant_id, merchant_name, branch_id, status, method, amount,
         line_count, due_at, prepared_by, prepared_by_name, replaces_id)
       select merchant_id, merchant_name, branch_id, 'approved', method, 40000, 1, due_at,
         prepared_by, prepared_by_name, id from payouts returning id, replaces_id as replaces`,
    );
    const [fresh] = rows;
    await b.owner.query("update payouts set status = 'paid' where id = $1", [fresh?.id]);
    const mine = await events("", books.secret);
    expect(mine.items.map(({ type, data }) => [type, data])).toEqual([
      ["statement.ready", { id: fresh?.replaces, amount: 90_000 }],
      ["statement.changed", { id: fresh?.replaces, amount: 70_000 }],
      ["statement.cancelled", { id: fresh?.replaces, amount: 70_000 }],
      ["statement.ready", { id: fresh?.id, amount: 40_000, replaces: fresh?.replaces }],
      ["statement.paid", { id: fresh?.id, amount: 40_000 }],
    ]);
    await send();
    expect(received).toEqual([]);
  });
});

describe("سيرفر لا يستقبل", () => {
  const ping = () => a.owner.must("POST", path(live, "webhook/ping"));

  test("إشعار واحد يفشل يُعاد وحده، ولا يؤخر غيره", async () => {
    answer = ({ type }) => (type === "ping" ? 500 : 200);
    await ping();
    await send();
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await send();
    expect(types()).toEqual(["ping", "shipment.out_for_delivery"]);
    expect(await hook()).toMatchObject({ state: "works", waiting: 1 });
    answer = () => 200;
    await passWait();
    await send();
    expect(types().at(-1)).toBe("ping");
    expect(received[0]?.headers["webhook-id"]).toBe(received[2]?.headers["webhook-id"]);
    expect((await hook()).waiting).toBe(0);
  });

  test("بعد كل محاولاته يبقى في السجل، ويُعاد بضغطة", async () => {
    answer = ({ type }) => (type === "ping" ? 500 : 200);
    await ping();
    await b.owner.query("update webhook_deliveries set attempts = 9 where status = 'waiting'");
    await send();
    const read = () => a.owner.must<KeyLog>("GET", path(live, "log"));
    const [last] = (await read()).deliveries;
    expect(last).toMatchObject({ status: "failed", httpStatus: 500, attempts: 10, nextAt: null });
    answer = () => 200;
    await a.owner.must("POST", path(live, `deliveries/${last?.id}/resend`));
    await send();
    expect((await read()).deliveries[0]).toMatchObject({ status: "sent", httpStatus: 200 });
  });

  test("عطل كامل: نسأل بواحد كل مدة، ثم يصل كل شيء عند عودته بلا نقص", async () => {
    answer = () => 503;
    await Promise.all(Array.from({ length: 12 }, ping));
    await send();
    expect(received).toHaveLength(10);
    expect(await hook()).toMatchObject({ state: "down", waiting: 12 });
    await send();
    expect(received).toHaveLength(10);
    await passWait();
    await send();
    expect(received).toHaveLength(11);
    answer = () => 200;
    received.length = 0;
    await passWait();
    await send();
    expect(new Set(received.map(({ event }) => event.id)).size).toBe(12);
    expect(await hook()).toMatchObject({ state: "works", waiting: 0, failingSince: null });
  });

  test("بعد ثلاثة أيام يتوقف ويُكتب السبب، ويعيده صاحبه فيصل ما فاته", async () => {
    answer = () => 503;
    await Promise.all(Array.from({ length: 6 }, ping));
    await send();
    await b.owner.query("update webhooks set failing_since = now() - interval '73 hours'");
    await passWait();
    await send();
    expect((await hook()).state).toBe("paused");
    const { rows } = await b.owner.query("select 1 from audit_log where action = 'webhook.paused'");
    expect(rows).toHaveLength(1);

    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    received.length = 0;
    await passWait();
    await send();
    expect(received).toEqual([]);
    answer = () => 200;
    await a.owner.must("POST", path(live, "webhook/resume"));
    await send();
    expect(types().sort()).toEqual([...Array(6).fill("ping"), "shipment.out_for_delivery"]);
  });
});

describe("القراءة بلا إشعارات", () => {
  test("من آخر ما قرأ، صفحة بعد صفحة، بلا تكرار ولا نقص", async () => {
    const start = (await events()).next;
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, number, "deliver");
    const first = await events(`?after=${start}&limit=1`);
    expect(first.items.map(({ type }) => type)).toEqual(["shipment.out_for_delivery"]);
    expect(first.has_more).toBe(true);
    const second = await events(`?after=${first.next}`);
    expect(second.items.map(({ type }) => type)).toEqual(["shipment.delivered"]);
    const third = await events(`?after=${second.next}`);
    expect(third).toEqual({ items: [], next: second.next, has_more: false });
  });

  test("ما كُتب في معاملة طويلة لا يفوت من قرأ قبل حفظها", async () => {
    const start = (await events()).next;
    const tell = (tx: Tx, n: number) =>
      tx.execute(sql`select tell_merchant(
        ${b.shop}, null, 'live', 'shipment.lost', ${JSON.stringify({ n })}::jsonb)`);
    const during = await b.db.asSystem(async (long) => {
      await tell(long, 1);
      await b.db.asSystem((tx) => tell(tx, 2));
      return eventsNow(`?after=${start}`);
    });
    expect(during.items).toEqual([]);
    const after = await events(`?after=${during.next}`);
    expect(after.items.map(({ data }) => data.n)).toEqual([1, 2]);
  });

  test("خطوات الشحنة التجريبية للمفتاح التجريبي وحده", async () => {
    const start = (await events()).next;
    const made = await a.call<ApiShipment>("POST", "shipments", a.order(), trial.secret);
    const { number } = made.body;
    const step = { step: "picked_up" };
    await a.call("POST", `test/shipments/${number}/move`, step, trial.secret);
    expect((await events("", trial.secret)).items.at(-1)).toMatchObject({
      ...{ type: "shipment.picked_up", data: { number, status: "picked_up" } },
    });
    expect((await events(`?after=${start}`)).items).toEqual([]);
  });

  test("مفتاح متجر لا يصله ما يخص غيره، وتاجر بلا مفتاح لا يُكتب له شيء", async () => {
    const store = await b.must<{ id: number }>(
      b.cookies.admin,
      "POST",
      `/api/merchants/${b.shop}/stores`,
      { name: "المنصور", branchId: b.najaf.id, address: null },
    );
    const his = await a.newKey({ storeIds: [store.id], name: "المنصور" });
    const count = async () =>
      Number((await b.owner.query("select count(*) n from api_events")).rows[0].n);
    const before = await count();
    await b.goOut(b.people.courier, await b.stored({ merchantId: b.shop2 }));
    expect(await count()).toBe(before);
    await b.owner.query(`select tell_merchant($1, $2, 'live', 'shipment.lost', '{}')`, [
      ...[b.shop, store.id],
    ]);
    await b.owner.query(`select tell_merchant($1, null, 'live', 'shipment.found', '{}')`, [b.shop]);
    expect((await events("", his.secret)).items.map(({ type }) => type)).toEqual(["shipment.lost"]);
  });
});

describe("العنوان والمفتاح", () => {
  test("لا يُقبل عنوان داخل شبكة", async () => {
    const wrong = ["http://shop.example/x", "https://10.0.0.5/x", "https://[::1]/", "https://db/"];
    for (const url of [...wrong, "https://shop.example:8080/", "https://a:b@shop.example/", "x"]) {
      expect((await a.owner.call("PUT", path(live, "webhook"), { url })).statusCode).toBe(422);
    }
  });

  test("بعد إيقاف المفتاح لا يصل شيء، ولا يبقى سره", async () => {
    const key = await a.newKey({ name: "قديم" });
    await a.owner.must("PUT", path(key, "webhook"), { url: address() });
    await a.owner.must("POST", path(key, "stop"));
    const { rowCount } = await b.owner.query("select 1 from webhooks where key_id = $1", [
      key.key.id,
    ]);
    expect(rowCount).toBe(0);
  });
});

test("«جرّب الآن» يمر بشحنة تجريبية حتى التسليم، فيصل كل حال إلى نظامه", async () => {
  await a.owner.must("PUT", path(trial, "webhook"), { url: address() });
  received.length = 0;
  const { number } = await a.owner.must<{ number: string }>("POST", path(trial, "try"));
  await send();
  const his = received.filter(({ event }) => event.data.number === number);
  expect(his.map(({ event }) => event.type).sort()).toEqual([
    "shipment.arrived",
    "shipment.delivered",
    "shipment.out_for_delivery",
    "shipment.picked_up",
  ]);
  const refused = await a.owner.call("POST", path(live, "try"));
  expect(refused.json().code).toBe("not_a_test_key");
});
