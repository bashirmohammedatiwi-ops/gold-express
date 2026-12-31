/** ما يحتاجه كل قياس: سيرفر كامل على قاعدة القياس، ودخول بأي دور، وتوقيت الطلبات */
import { randomBytes, randomInt } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { buildApp } from "../src/app.ts";
import { Db, onlyRow } from "../src/db/client.ts";
import {
  encryptSecret,
  hashPassword,
  newTotpSecret,
  totpCode,
  totpStep,
} from "../src/lib/crypto.ts";
import { createSecrets } from "../src/modules/auth/secrets.ts";
import { benchConfig, CARRIERS_ORIGIN, ORIGIN, PORTAL_ORIGIN } from "./bench-config.ts";
import { APP_URL, OWNER_URL } from "./env.ts";

const PASSWORD = "bench-only-password";
const KEY = randomBytes(32);
/** لسيرفر منفصل يعرف من دخل من هنا */
export const SECRETS_KEY = KEY.toString("base64");
export { ORIGIN };

/** BENCH_ROUNDS=1 نظرة سريعة: هل يعمل كل مسار، وأيها بطيء جداً */
const ROUNDS = Number(process.env.BENCH_ROUNDS ?? 40);
/** ما كان بطيئاً يكفيه عدد أقل، حتى ينتهي القياس كله في نحو دقيقة */
const FEWEST_ROUNDS = 5;
const MS_FOR_EACH = 3000;

export const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
export const db = new Db(APP_URL);
export const app = await buildApp(benchConfig(APP_URL, KEY, join(tmpdir(), "dahab-bench-files")));

/** الناس في شبكات كثيرة، وحد الشبكة الواحدة ليس ما نقيسه */
export const someAddress = () => `10.0.${randomInt(256)}.${randomInt(256)}`;

/** جلسة موظف، أو كوكي من يدخل من باب آخر باسمه */
export type Session = string | Record<string, string>;
const originOf = (url: string) => {
  if (url.startsWith("/api/merchant-app/")) return PORTAL_ORIGIN;
  return url.startsWith("/api/carrier-app/") ? CARRIERS_ORIGIN : ORIGIN;
};
export async function call(
  session: Session,
  method: "GET" | "POST",
  url: string,
  payload?: object,
) {
  const response = await app.inject({
    method,
    url,
    remoteAddress: someAddress(),
    headers: { origin: originOf(url) },
    cookies: typeof session === "string" ? { dahab_session: session } : session,
    ...(payload ? { payload } : {}),
  });
  if (response.statusCode >= 400) throw new Error(`${method} ${url}: ${response.body}`);
  return response;
}

const passwordHash = await hashPassword(PASSWORD);
export async function signIn(where: string): Promise<string> {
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

/** رقم الصف الوحيد الذي يرجعه الاستعلام */
export async function onlyId(query: string, values: unknown[] = []): Promise<string> {
  const { rows } = await owner.query<{ id: string }>(query, values);
  return onlyRow(rows).id;
}

/** كما يُحفظ السر في القاعدة */
export const lock = (secret: string) => encryptSecret(secret, KEY);

export const results: { name: string; typical: number; slowest: number; target: number }[] = [];
export function record(name: string, target: number, times: number[]) {
  const sorted = times.toSorted((a, b) => a - b);
  const at = (share: number) => Math.round(sorted[Math.floor((sorted.length - 1) * share)] ?? 0);
  results.push({ name, typical: at(0.5), slowest: at(0.95), target });
  console.error(`${name}: ${at(0.5)} / ${at(0.95)} ms`);
}
export async function timed(run: () => Promise<unknown>): Promise<number> {
  const started = performance.now();
  await run();
  return performance.now() - started;
}
/**
 * ما يسبق القياس: كل مسار مرة على الأقل، فأول فتح يقيس القرص لا عملنا. وحتى يستقر ما يُحفظ من خطط
 * الاستعلامات (db/remembering-client.ts): عشرون مرة قبل الحفظ، وخمس في كل اتصال، ثم حكم ثانٍ بعد
 * عشرين. سيرفر يعمل من ساعة تجاوز هذا كله، فهو ما نقيسه. BENCH_COLD=1 يقيس أول الفتح
 */
const SETTLED_AFTER = process.env.BENCH_COLD || process.env.BENCH_ROUNDS ? 0 : 80;
const SETTLING_MS = 10_000;
/** مسار ثابت، أو مسار مختلف في كل مرة حتى لا نقيس ما بقي في ذاكرة السيرفر */
export async function measure(
  name: string,
  target: number,
  session: Session,
  urls: string[],
  bodies: object[] = [],
) {
  const ask = (round: number) => {
    const body = bodies[round % bodies.length];
    return call(session, body ? "POST" : "GET", urls[round % urls.length] ?? "", body);
  };
  // حد الموظف الواحد 1200 طلب في الدقيقة، ونحن نطلب بلا توقف
  await owner.query("delete from rate_counters");
  const different = Math.min(ROUNDS, Math.max(urls.length, bodies.length));
  const before = SETTLED_AFTER && Math.max(SETTLED_AFTER, different);
  const started = performance.now();
  for (let round = 0; round < before; round++) {
    if (round >= different && performance.now() - started > SETTLING_MS) break;
    await ask(round);
  }
  const times: number[] = [];
  const isEnough = (round: number) =>
    round >= ROUNDS || (round >= FEWEST_ROUNDS && times.reduce((a, b) => a + b, 0) > MS_FOR_EACH);
  for (let round = 0; !isEnough(round); round++) times.push(await timed(() => ask(round)));
  record(name, target, times);
}

export const OPEN = 500;
export const PAGE = 1000;

export async function closeAll() {
  await app.close();
  await db.close();
  await owner.end();
}
