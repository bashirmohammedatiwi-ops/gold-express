/** نظام تاجر يعمل معنا: إنشاء الشحنة وقراءتها، ووصول ما يحدث إلى مئات الأنظمة معاً */
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { sha256 } from "../src/lib/crypto.ts";
import { newSecret } from "../src/modules/merchant-keys/key-auth.ts";
import { newSigningSecret } from "../src/modules/webhooks/signing.ts";
import { app, lock, owner, record } from "./harness.ts";

const CREATE = 300;
const BATCH = 3000;
const ARRIVE = 10_000;
const ROUNDS = 40;
/** أنظمة تستقبل، وما يحدث لكل منها في اللحظة نفسها. سيرفر التاجر يجيب بعد 100 م.ث */
const SYSTEMS = 200;
const EVENTS_FOR_EACH = 10;
const ANSWER_AFTER = 100;

/** مفاتيح لأول التجار، وأكبرهم أولها */
async function addKeys(count: number): Promise<{ id: number; secret: string }[]> {
  const { rows } = await owner.query<{ id: number }>(
    `select id from merchants where is_active order by phone = '07999999999' desc, id limit $1`,
    [count],
  );
  const keys: { id: number; secret: string }[] = [];
  for (const { id: merchantId } of rows) {
    const secret = newSecret("live");
    const { rows: made } = await owner.query<{ id: number }>(
      `with member as (
         insert into merchant_members
           (merchant_id, job, full_name, powers, all_stores, discount_per_shipment, discount_per_day)
         values ($1, 'store_manager', 'مفتاح القياس', '{fee.read,claims.open}', true, 0, 0)
         returning id)
       insert into merchant_keys (member_id, merchant_id, name, mode, work, key_hash, tail, addresses)
       select id, $1, 'القياس', 'live', 'store', $2, 'tail', '{}' from member
       returning member_id as id`,
      [merchantId, sha256(secret)],
    );
    keys.push({ id: made[0]?.id ?? 0, secret });
  }
  return keys;
}

const order = () => ({
  ...{ reference: randomUUID(), name: "زبون", phone: "07705550121", cod_amount: 45_000 },
  ...{ province: "البصرة", address: "العشار، قرب جامع الرشيد" },
});

export async function measureLink() {
  const keys = await addKeys(SYSTEMS);
  const [big] = keys;
  if (!big) throw new Error("no merchants");
  const ask = async (method: "GET" | "POST", path: string, payload?: object) => {
    // حد الدقيقة لا يقف في طريق القياس
    await owner.query("delete from rate_counters");
    const headers = { authorization: `Bearer ${big.secret}` };
    const url = `/v1/${path}`;
    const start = performance.now();
    const answer = await app.inject({ method, url, headers, ...(payload && { payload }) });
    if (answer.statusCode >= 400) throw new Error(`${method} ${path}: ${answer.body}`);
    return { ms: performance.now() - start, body: answer.json() };
  };
  const each = async (
    name: string,
    most: number,
    rounds: number,
    run: () => ReturnType<typeof ask>,
  ) => {
    const times: number[] = [];
    for (let round = 0; round < rounds; round++) times.push((await run()).ms);
    record(`الربط: ${name}`, most, times);
  };
  const { body: first } = await ask("POST", "shipments", order());
  await each("إنشاء شحنة", CREATE, ROUNDS, () => ask("POST", "shipments", order()));
  await each("دفعة من 100", BATCH, 5, () =>
    ask("POST", "shipments", { shipments: Array.from({ length: 100 }, order) }),
  );
  await each("قراءة شحنة", CREATE, ROUNDS, () => ask("GET", `shipments/${first.number}`));
  await each("بحث برقم الطلب", CREATE, ROUNDS, () =>
    ask("GET", `shipments?reference=${first.reference}`),
  );
  await each("ما حدث منذ آخر قراءة", CREATE, ROUNDS, () => ask("GET", "events"));
  await measureArrival(keys.map(({ id }) => id));
}

/** من لحظة كتابة الحدث إلى وصوله، والمرسل يدور كل ثانيتين كما في السيرفر */
async function measureArrival(keyIds: number[]) {
  const times: number[] = [];
  let start = 0;
  const shop = http.createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      times.push(performance.now() - start);
      setTimeout(() => response.writeHead(200).end(), ANSWER_AFTER);
    });
  });
  await new Promise<void>((ready) => shop.listen(0, "localhost", ready));
  const url = `http://localhost:${(shop.address() as AddressInfo).port}/`;
  // ما بقي من قياس سابق يرسل إلى سيرفر أُغلق
  await owner.query("delete from webhooks");
  await owner.query(
    `insert into webhooks (key_id, url, secret, powers, cursor_xact)
     select id, $2, $3, '{shipments.read}', pg_snapshot_xmin(pg_current_snapshot())
     from unnest($1::int[]) id`,
    [keyIds, url, lock(newSigningSecret())],
  );
  start = performance.now();
  await owner.query(
    `insert into api_events (merchant_id, mode, type, data)
     select k.merchant_id, 'live', 'shipment.delivered', jsonb_build_object('number', 'B' || k.member_id || n)
     from merchant_keys k, generate_series(1, $2) n where k.member_id = any ($1::int[])`,
    [keyIds, EVENTS_FOR_EACH],
  );
  while (times.length < SYSTEMS * EVENTS_FOR_EACH) {
    await new Promise((next) => setTimeout(next, 2000));
    await app.background.runNow("webhooks");
    if (performance.now() - start > 60_000) throw new Error(`only ${times.length} arrived`);
  }
  shop.close();
  record(`الربط: وصول ${times.length} إشعار إلى ${SYSTEMS} نظام`, ARRIVE, times);
}
