/** سيرفر لاختبارات المتصفح: قاعدة جديدة ببيانات وهمية في كل تشغيل */
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { migrateDatabase } from "../src/db/migrate.ts";

/** رقم يفتح نسخة ثانية بجانب الأولى: منافذها وقاعدتها وحدها، فتعمل مجموعتان معاً */
const slot = Number(process.env.E2E_SLOT ?? 0);
const database = slot ? `dahab_e2e_${slot}` : "dahab_e2e";
const base = process.env.TEST_OWNER_URL ?? "postgres://postgres:devpass@localhost:5432/postgres";
const at = (user: string, password: string, path: string) => {
  const url = new URL(base);
  Object.assign(url, { username: user, password, pathname: path });
  return url.href;
};
const { username, password } = new URL(base);

const client = new Client({ connectionString: at(username, password, "/postgres") });
await client.connect();
await client.query(`drop database if exists ${database} with (force)`);
await client.query(`create database ${database}`);
await client.end();

const appUrl = at("dahab_app", "devapp", `/${database}`);
await migrateDatabase(at(username, password, `/${database}`), appUrl);

Object.assign(process.env, {
  NODE_ENV: "development",
  DATABASE_URL: appUrl,
  MIGRATION_DATABASE_URL: at(username, password, `/${database}`),
  SECRETS_KEY: randomBytes(32).toString("base64"),
  WEB_ORIGIN: `http://localhost:${3100 + slot}`,
  MERCHANT_ORIGIN: "http://localhost:3200",
  PORTAL_ORIGIN: `http://portal.localhost:${3100 + slot}`,
  CARRIERS_ORIGIN: `http://carriers.localhost:${3100 + slot}`,
  PORT: String(4100 + slot),
  // off: الرمز من تطبيق المصادقة، كما نبدأ قبل اختيار مزود الرسائل
  MESSAGES: process.env.MESSAGES ?? "print",
  ASSISTANT: "rehearsal",
});
await import("../src/cli/seed.ts");
await import("../src/main.ts");
