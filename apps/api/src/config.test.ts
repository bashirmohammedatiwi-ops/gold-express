import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

const REAL = {
  DATABASE_URL: "postgres://dahab_app@db/dahab",
  SECRETS_KEY: Buffer.alloc(32).toString("base64"),
  WEB_ORIGIN: "https://dahab.example",
};
const BUCKET = { BUCKET_URL: "https://s3.example/dahab/", BUCKET_KEY_ID: "id", BUCKET_KEY: "key" };
const load = (more: Record<string, string>) => () => loadConfig({ ...REAL, ...more });

test("الإعداد الحقيقي بلا حسابات خارجية يعمل، وكل حساب يحتاج مفتاحه", () => {
  expect(load({})().MESSAGES).toBe("off");
  expect(load(BUCKET)().BUCKET_URL).toBe("https://s3.example/dahab");
  expect(load({ MESSAGES: "otpiq", MESSAGES_KEY: "sk" })().MESSAGES).toBe("otpiq");
  expect(load({ BUCKET_URL: "", BUCKET_KEY: "", APP_URL: "" })().BUCKET_URL).toBeUndefined();
  expect(load({ MESSAGES: "otpiq" })).toThrow(/MESSAGES_KEY/);
  expect(load({})().PUSH).toBe("off");
  expect(load({ PUSH: "fcm" })).toThrow(/PUSH_KEY/);
  expect(load({ BUCKET_URL: BUCKET.BUCKET_URL })).toThrow(/go together/);
  expect(load({ BUCKET_KEY: "key" })).toThrow(/go together/);
});

test("ما يكشف بيانات الناس يوقف السيرفر الحقيقي قبل أن يبدأ", () => {
  expect(load({ MESSAGES: "print" })).toThrow(/print/);
  expect(load({ PUSH: "print" })).toThrow(/PUSH=print/);
  expect(load({ WEBHOOKS_LOCAL: "true" })).toThrow(/WEBHOOKS_LOCAL/);
  expect(load({ ASSISTANT: "rehearsal" })).toThrow(/rehearsal/);
  expect(load({ ...BUCKET, BUCKET_URL: "http://s3.example/dahab" })).toThrow(/https/);
});

test("لكل بوابة اسم وحدها غير اسم لوحة الموظفين، وإلا اختلط دخولهم", () => {
  expect(load({ PORTAL_ORIGIN: "https://portal.example/" })().PORTAL_ORIGIN).toBe(
    "https://portal.example",
  );
  expect(load({ PORTAL_ORIGIN: REAL.WEB_ORIGIN })).toThrow(/PORTAL_ORIGIN/);
  const portal = "https://portal.example";
  for (const taken of [REAL.WEB_ORIGIN, portal]) {
    const both = { PORTAL_ORIGIN: portal, CARRIERS_ORIGIN: taken };
    expect(load(both)).toThrow(/CARRIERS_ORIGIN/);
  }
});

test("نسخة التدريب لا تصل حساباً مدفوعاً ولا مخزن الصور", () => {
  expect(load({ TRAINING: "true", ...BUCKET })).toThrow(/never uses a bucket/);
  expect(load({ TRAINING: "true", ASSISTANT: "claude", ASSISTANT_KEY: "k" })).toThrow(/paid/);
});
