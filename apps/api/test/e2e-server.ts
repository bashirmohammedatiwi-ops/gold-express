/** سيرفر لاختبارات المتصفح: قاعدة جديدة ببيانات وهمية في كل تشغيل */
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { migrateDatabase } from "../src/db/migrate.ts";

const base = process.env.TEST_OWNER_URL ?? "postgres://postgres:devpass@localhost:5432/postgres";
const at = (user: string, password: string, path: string) => {
  const url = new URL(base);
  Object.assign(url, { username: user, password, pathname: path });
  return url.href;
};
const { username, password } = new URL(base);

const client = new Client({ connectionString: at(username, password, "/postgres") });
await client.connect();
await client.query("drop database if exists dahab_e2e with (force)");
await client.query("create database dahab_e2e");
await client.end();

const appUrl = at("dahab_app", "devapp", "/dahab_e2e");
await migrateDatabase(at(username, password, "/dahab_e2e"), appUrl);

Object.assign(process.env, {
  NODE_ENV: "development",
  DATABASE_URL: appUrl,
  MIGRATION_DATABASE_URL: at(username, password, "/dahab_e2e"),
  SECRETS_KEY: randomBytes(32).toString("base64"),
  WEB_ORIGIN: "http://localhost:3100",
  MERCHANT_ORIGIN: "http://localhost:3200",
  PORT: "4100",
  // off: الرمز من تطبيق المصادقة، كما نبدأ قبل اختيار مزود الرسائل
  MESSAGES: process.env.MESSAGES ?? "print",
  ASSISTANT: "rehearsal",
});
await import("../src/cli/seed.ts");
await import("../src/main.ts");
