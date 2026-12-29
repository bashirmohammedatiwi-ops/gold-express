/** شركة تجريبية كاملة على قاعدة جديدة، وسيرفرها في هذه العملية */
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { buildApp } from "../src/app.ts";
import { migrateDatabase } from "../src/db/migrate.ts";

const SERVER = process.env.TEST_OWNER_URL ?? "postgres://postgres:devpass@localhost:5432/postgres";
const DATABASE = "dahab_sweep";
const at = (user: string, password: string, path: string) =>
  Object.assign(new URL(SERVER), { username: user, password, pathname: `/${path}` }).href;
const { username, password } = new URL(SERVER);
const OWNER_URL = at(username, password, DATABASE);
const APP_URL = at("dahab_app", "devapp", DATABASE);

const server = new Client({ connectionString: at(username, password, "postgres") });
await server.connect();
await server.query(`drop database if exists ${DATABASE} with (force)`);
await server.query(`create database ${DATABASE}`);
await server.end();
await migrateDatabase(OWNER_URL, APP_URL);

const FILES = join(tmpdir(), "dahab-sweep-files");
const KEY = randomBytes(32);
export const STAFF_ORIGIN = "http://localhost:3000";
export const MERCHANT_ORIGIN = "http://localhost:3200";
export const CARRIERS_ORIGIN = "http://localhost:3300";
Object.assign(process.env, {
  NODE_ENV: "development",
  DATABASE_URL: APP_URL,
  MIGRATION_DATABASE_URL: OWNER_URL,
  SECRETS_KEY: KEY.toString("base64"),
  WEB_ORIGIN: STAFF_ORIGIN,
  PHOTOS_DIR: FILES,
  BUCKET_REGION: "auto",
});
await import("../src/cli/seed.ts");

export const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
export const app = await buildApp({
  NODE_ENV: "test",
  APP_OLDEST: 1,
  APP_NEWEST: 1,
  DATABASE_URL: APP_URL,
  SECRETS_KEYS: [KEY],
  WEB_ORIGIN: STAFF_ORIGIN,
  MERCHANT_ORIGIN,
  CARRIERS_ORIGIN,
  PORT: 0,
  DB_POOL_SIZE: 20,
  HOST: "127.0.0.1",
  TRUST_PROXY: "",
  WEBHOOKS_LOCAL: false,
  TRAINING: false,
  FILES_DIR: FILES,
  PHOTOS_DIR: FILES,
  BUCKET_REGION: "auto",
  MESSAGES: "off",
  PUSH: "off" as const,
  BACKGROUND: false,
  ASSISTANT: "off" as const,
});
