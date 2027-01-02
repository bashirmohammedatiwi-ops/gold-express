/** إعدادات القياس المشتركة بلا تشغيل خدمات خارجية أو مهام خلفية. */
import type { Config } from "../src/config.ts";
export const ORIGIN = "http://localhost:3000";
/** لكل باب عنوان وحده، فلا تختلط جلسة بجلسة */
export const PORTAL_ORIGIN = "http://localhost:3002";
export const CARRIERS_ORIGIN = "http://localhost:3003";
export function benchConfig(database: string, key: Buffer, folder: string): Config {
  return {
    NODE_ENV: "test",
    APP_OLDEST: 1,
    APP_NEWEST: 1,
    DATABASE_URL: database,
    SECRETS_KEYS: [key],
    WEB_ORIGIN: ORIGIN,
    PORTAL_ORIGIN,
    CARRIERS_ORIGIN,
    PORT: 0,
    DB_POOL_SIZE: 20,
    HOST: "127.0.0.1",
    TRUST_PROXY: "",
    WEBHOOKS_LOCAL: true,
    TRAINING: false,
    FILES_DIR: folder,
    PHOTOS_DIR: folder,
    BUCKET_REGION: "auto",
    MESSAGES: "off",
    SIGN_IN_CODES: "on",
    PUSH: "off" as const,
    BACKGROUND: false,
    ASSISTANT: "off" as const,
  };
}
