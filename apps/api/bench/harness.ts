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
import { APP_URL, OWNER_URL } from "./env.ts";

const PASSWORD = "bench-only-password";
const KEY = randomBytes(32);
/** لسيرفر منفصل يعرف من دخل من هنا */
export const SECRETS_KEY = KEY.toString("base64");
export const ORIGIN = "http://localhost:3000";
/** BENCH_ROUNDS=1 نظرة سريعة: هل يعمل كل مسار، وأيها بطيء جداً */
const ROUNDS = Number(process.env.BENCH_ROUNDS ?? 40);
/** ما كان بطيئاً يكفيه عدد أقل، حتى ينتهي القياس كله في نحو دقيقة */
const FEWEST_ROUNDS = 5;
const MS_FOR_EACH = 3000;

export const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
export const db = new Db(APP_URL);
export const app = await buildApp({
  NODE_ENV: "test",
  APP_OLDEST: 1,
  APP_NEWEST: 1,
  DATABASE_URL: APP_URL,
  SECRETS_KEYS: [KEY],
  WEB_ORIGIN: ORIGIN,
  PORT: 0,
  DB_POOL_SIZE: 20,
  HOST: "127.0.0.1",
  TRUST_PROXY: "",
  WEBHOOKS_LOCAL: true,
  TRAINING: false,
  FILES_DIR: join(tmpdir(), "dahab-bench-files"),
  PHOTOS_DIR: join(tmpdir(), "dahab-bench-files"),
  BUCKET_REGION: "auto",
  MESSAGES: "off",
  PUSH: "off" as const,
  BACKGROUND: false,
  ASSISTANT: "off" as const,
});

/** الناس في شبكات كثيرة، وحد الشبكة الواحدة ليس ما نقيسه */
export const someAddress = () => `10.0.${randomInt(256)}.${randomInt(256)}`;

/** جلسة موظف، أو كوكي من يدخل من باب آخر باسمه */
export type Session = string | Record<string, string>;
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
    headers: { origin: ORIGIN },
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
/** مسار ثابت، أو مسار مختلف في كل مرة حتى لا نقيس ما بقي في الذاكرة */
export async function measure(
  name: string,
  target: number,
  session: Session,
  urls: string[],
  bodies: object[] = [],
) {
  const times: number[] = [];
  const isEnough = (round: number) =>
    round >= ROUNDS || (round >= FEWEST_ROUNDS && times.reduce((a, b) => a + b, 0) > MS_FOR_EACH);
  for (let round = 0; !isEnough(round); round++) {
    const url = urls[round % urls.length] ?? "";
    const body = bodies[round % bodies.length];
    times.push(await timed(() => call(session, body ? "POST" : "GET", url, body)));
  }
  record(name, target, times);
}

export const OPEN = 500;
export const PAGE = 1000;

export async function closeAll() {
  await app.close();
  await db.close();
  await owner.end();
}
