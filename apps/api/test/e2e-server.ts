/** سيرفر لاختبارات المتصفح: قاعدة جديدة ببيانات وهمية في كل تشغيل */
import { randomBytes } from "node:crypto";
import { migrateDatabase } from "../src/db/migrate.ts";
import { appUrl, createDatabase, ownerUrl, slot } from "./e2e-database.ts";

await createDatabase();
await migrateDatabase(ownerUrl, appUrl);

Object.assign(process.env, {
  NODE_ENV: "development",
  DATABASE_URL: appUrl,
  MIGRATION_DATABASE_URL: ownerUrl,
  SECRETS_KEY: randomBytes(32).toString("base64"),
  WEB_ORIGIN: `http://localhost:${3100 + slot}`,
  MERCHANT_ORIGIN: "http://localhost:3200",
  PORTAL_ORIGIN: `http://portal.localhost:${3100 + slot}`,
  CARRIERS_ORIGIN: `http://carriers.localhost:${3100 + slot}`,
  PORT: String(4100 + slot),
  // off: الرمز من تطبيق المصادقة، كما نبدأ قبل اختيار مزود الرسائل
  MESSAGES: process.env.MESSAGES ?? "print",
  SIGN_IN_CODES: process.env.SIGN_IN_CODES ?? "on",
  ASSISTANT: "rehearsal",
});
await import("../src/cli/seed.ts");
await import("../src/main.ts");
