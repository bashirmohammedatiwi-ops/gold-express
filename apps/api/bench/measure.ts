/**
 * يقيس الشاشات الأساسية والمسح على القاعدة التي ملأها fill.ts: pnpm --filter @dahab/api bench
 * يمر كل طلب من السيرفر كاملاً: الجلسة والصلاحية والعزل ثم القاعدة.
 */
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { buildApp } from "../src/app.ts";
import { Db } from "../src/db/client.ts";
import {
  encryptSecret,
  hashPassword,
  newTotpSecret,
  totpCode,
  totpStep,
} from "../src/lib/crypto.ts";
import { createSecrets } from "../src/modules/auth/secrets.ts";
import { APP_URL, OWNER_URL } from "./env.ts";

const PASSWORD = "bench-only-password";
const KEY = randomBytes(32);
const ORIGIN = "http://localhost:3000";
const ROUNDS = 40;
/** ما كان بطيئاً يكفيه عدد أقل، حتى ينتهي القياس كله في نحو دقيقة */
const FEWEST_ROUNDS = 5;
const MS_FOR_EACH = 3000;
/** موظفون يمسحون معاً: 50 مسحة في الثانية، ضعف معدل 150,000 شحنة في اليوم */
const SCANNERS = 50;
const SCANS_EACH = 15;

const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
const db = new Db(APP_URL);
const app = await buildApp({
  NODE_ENV: "test",
  DATABASE_URL: APP_URL,
  SECRETS_KEYS: [KEY],
  WEB_ORIGIN: ORIGIN,
  PORT: 0,
  DB_POOL_SIZE: 20,
  HOST: "127.0.0.1",
  TRUST_PROXY: "",
});

async function call(cookie: string, method: "GET" | "POST", url: string, payload?: object) {
  const response = await app.inject({
    method,
    url,
    headers: { origin: ORIGIN },
    cookies: { dahab_session: cookie },
    ...(payload ? { payload } : {}),
  });
  if (response.statusCode >= 400) throw new Error(`${method} ${url}: ${response.body}`);
  return response;
}

const passwordHash = await hashPassword(PASSWORD);
async function signIn(where: string): Promise<string> {
  const { rows } = await owner.query<{ id: string; phone: string }>(
    `select id, phone from users where ${where} order by phone limit 1`,
  );
  const [user] = rows;
  if (!user) throw new Error(`no user with ${where}`);
  const secret = newTotpSecret();
  await owner.query("delete from user_secrets where user_id = $1", [user.id]);
  await owner.query("update users set mfa_enabled_at = now() where id = $1", [user.id]);
  await db.asSystem((tx) =>
    createSecrets(tx, { userId: user.id, passwordHash, totpSecret: encryptSecret(secret, KEY) }),
  );
  const response = await call("", "POST", "/api/auth/login", {
    phone: user.phone,
    password: PASSWORD,
  });
  const cookie = response.cookies.find(({ name }) => name === "dahab_session")?.value;
  if (!cookie) throw new Error("no session");
  await call(cookie, "POST", "/api/auth/mfa", { code: totpCode(secret, totpStep()) });
  return cookie;
}

const results: { name: string; typical: number; slowest: number; target: number }[] = [];
function record(name: string, target: number, times: number[]) {
  const sorted = times.toSorted((a, b) => a - b);
  const at = (share: number) => Math.round(sorted[Math.floor((sorted.length - 1) * share)] ?? 0);
  results.push({ name, typical: at(0.5), slowest: at(0.95), target });
  console.error(`${name}: ${at(0.5)} / ${at(0.95)} ms`);
}
async function timed(run: () => Promise<unknown>): Promise<number> {
  const started = performance.now();
  await run();
  return performance.now() - started;
}
/** مسار ثابت، أو مسار مختلف في كل مرة حتى لا نقيس ما بقي في الذاكرة */
async function measure(
  name: string,
  target: number,
  cookie: string,
  urls: string[],
  bodies: object[] = [],
) {
  const times: number[] = [];
  const isEnough = (round: number) =>
    round >= ROUNDS || (round >= FEWEST_ROUNDS && times.reduce((a, b) => a + b, 0) > MS_FOR_EACH);
  for (let round = 0; !isEnough(round); round++) {
    const url = urls[round % urls.length] ?? "";
    const body = bodies[round % bodies.length];
    times.push(await timed(() => call(cookie, body ? "POST" : "GET", url, body)));
  }
  record(name, target, times);
}

const company = await signIn("role = 'hq_admin'");
const manager = await signIn("role = 'branch_manager' and branch_id = 100");

type Sample = { number: string; phone: string; name: string; merchantId: number };
const { rows: samples } = await owner.query<Sample>(
  `select number, recipient_phone as phone, merchant_name as name,
     merchant_id as "merchantId" from shipments
   where id in (select (random() * (select max(id) from shipments))::bigint from generate_series(1, 80))
     -- أرقام التاجر الكبير مصطنعة، وملفه يُقاس وحده
     and number not like 'BIG%'`,
);
const of = (url: (sample: Sample) => string) => samples.map(url);
const search = (text: string) => `/api/shipments?q=${encodeURIComponent(text)}`;

const OPEN = 500;
const PAGE = 1000;
await measure("الرئيسية، كل الشركة", PAGE, company, ["/api/overview"]);
await measure("الرئيسية، فرع واحد", PAGE, manager, ["/api/overview?branchId=100"]);
await measure("جدول الفروع", PAGE, company, ["/api/overview/branches"]);
await measure("مندوبو الفرع", PAGE, manager, ["/api/branches/100/couriers"]);
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Baghdad" });
const { rows: busiest } = await owner.query<{ id: string }>(
  `select holder_user_id as id from shipments where current_branch_id = 100
     and status = 'out_for_delivery' group by 1 order by count(*) desc limit 5`,
);
await measure("جدول مندوبي الفرع", PAGE, manager, ["/api/couriers?branchId=100"]);
await measure(
  "يوم مندوب",
  OPEN,
  manager,
  busiest.map(({ id }) => `/api/couriers/${id}/day`),
);
await measure("توزيع مخزن الفرع", PAGE, manager, [`/api/dispatch?branchId=100&day=${today}`]);
await measure("تنبيهات الفرع", PAGE, manager, ["/api/branch-alerts?branchId=100"]);
await measure("عمل المخزن", PAGE, manager, ["/api/store-work?branchId=100"]);
await measure("رحلات الفرع", PAGE, manager, ["/api/trips?branchId=100"]);
await measure("آخر الشحنات، كل الشركة", PAGE, company, ["/api/shipments"]);
await measure("آخر الشحنات، فرع واحد", PAGE, manager, ["/api/shipments"]);
await measure("المتأخرة، كل الشركة", PAGE, company, ["/api/shipments?late=true"]);
await measure("في المخزن، فرع واحد", PAGE, manager, ["/api/shipments?status=at_warehouse"]);
await measure(
  "بحث برقم الشحنة",
  OPEN,
  company,
  of(({ number }) => search(number)),
);
await measure(
  "بحث بالهاتف",
  OPEN,
  company,
  of(({ phone }) => search(phone)),
);
await measure(
  "بحث باسم التاجر، كل الشركة",
  OPEN,
  company,
  of(({ name }) => search(name)),
);
await measure(
  "بحث باسم التاجر، فرع واحد",
  OPEN,
  manager,
  of(({ name }) => search(name)),
);
await measure(
  "فتح شحنة",
  OPEN,
  company,
  of(({ number }) => `/api/shipments/${number}`),
);
await measure("التجار", PAGE, company, ["/api/merchants"]);
await measure("ملف تاجر", PAGE, company, ["/api/merchants/1000", "/api/merchants/2000"]);
const { rows: big } = await owner.query<{ id: number }>(
  "select id from merchants where phone = '07999999999'",
);
const bigFile = `/api/merchants/${big[0]?.id}`;
await measure("ملف تاجر له 876 ألف شحنة", PAGE, company, [bigFile]);
await measure("ملفه من فرعه", PAGE, manager, [bigFile]);
await measure(
  "أثر سعر جديد لمحافظة",
  PAGE,
  company,
  ["/api/prices/preview"],
  ["baghdad", "basra", "najaf"].map((governorate) => ({
    priceListId: null,
    originBranchId: null,
    governorate,
    isCenter: true,
    fee: 6000,
  })),
);
await measure("الاتفاقات تحت الحد", PAGE, company, ["/api/agreements?show=below_floor"]);
await measure("أثر اتفاق", PAGE, company, ["/api/agreements/1", "/api/agreements/2"]);
await measure("سجل التغييرات", PAGE, company, ["/api/audit"]);
await measure("الفريق", PAGE, company, ["/api/users"]);

// حدود البحث لكل موظف مرفوعة هنا، حتى نقيس السرعة لا الحد
await owner.query(
  "update customer_card_settings set user_searches_per_minute = 1e6, merchant_searches_per_day = 1e6",
);
await owner.query(
  "insert into module_switches (module, enabled) values ('customers', true) on conflict do nothing",
);
const card = "/api/customer-lookups";
const CARD = 150;
await measure(
  "بطاقة زبون التاجر نفسه",
  CARD,
  company,
  [card],
  samples.map(({ phone, merchantId }) => ({ merchantId, phone })),
);
await measure(
  "بطاقة زبون مسجل عند تاجر آخر",
  CARD,
  company,
  [card],
  samples.map(({ phone, merchantId }) => ({ merchantId: merchantId === 1 ? 2 : 1, phone })),
);

// موظف في كل فرع، وكل منهم يمسح شحنة في الثانية. كل شحنة تُمسح مرة، لأن العملية تنقلها
const scans: number[] = [];
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const scanners: { cookie: string; url: string; numbers: string[] }[] = [];
for (let branchId = 1; branchId <= SCANNERS; branchId++) {
  // في آخر النهار لا يبقى جديد ينتظر الإدخال، فنعيد إلى أصحابها بعض ما في المخزن
  const { rows } = await owner.query<{ number: string }>(
    `update shipments set status = 'new', holder_type = 'merchant', holder_user_id = null
     where id in (select id from shipments
       where current_branch_id = $1 and origin_branch_id = $1 and status = 'at_warehouse' limit $2)
     returning number`,
    [branchId, SCANS_EACH],
  );
  const cookie = await signIn(`role = 'operations' and branch_id = ${branchId}`);
  const session = await call(cookie, "POST", "/api/scan-sessions", { kind: "receive", branchId });
  const url = `/api/scan-sessions/${session.json().id}/scans`;
  scanners.push({ cookie, url, numbers: rows.map(({ number }) => number) });
}
await Promise.all(
  scanners.map(async ({ cookie, url, numbers }) => {
    await pause(Math.random() * 1000);
    for (const number of numbers) {
      const body = { requestId: crypto.randomUUID(), code: number };
      const took = await timed(async () => {
        const { scan } = (await call(cookie, "POST", url, body)).json();
        if (!scan.ok) throw new Error(`${number}: ${scan.message}`);
      });
      scans.push(took);
      await pause(1000 - took);
    }
  }),
);
record(`مسح ${scans.length} شحنة، ${SCANNERS} موظفاً معاً`, 200, scans);

const { rows: size } = await owner.query<{ shipments: number; events: number; bytes: string }>(
  `select (select count(*)::int from shipments) as shipments,
     (select count(*)::int from shipment_events) as events,
     pg_size_pretty(pg_database_size(current_database())) as bytes`,
);
await app.close();
await db.close();
await owner.end();

console.log(size[0]);
console.log("| ما قسناه | المعتاد (م.ث) | الأبطأ 5% (م.ث) | الهدف (م.ث) |\n|---|---|---|---|");
for (const { name, typical, slowest, target } of results) {
  console.log(`| ${name} | ${typical} | ${slowest} | ${target} |`);
}
if (results.some(({ slowest, target }) => slowest > target)) process.exitCode = 1;
