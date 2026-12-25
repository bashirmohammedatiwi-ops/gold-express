import { Client, escapeIdentifier } from "pg";
import { migrateDatabase } from "../src/db/migrate.ts";
import { APP_URL, OWNER_URL } from "./env.ts";

/** قاعدة نظيفة لكل تشغيل، بالترحيلات نفسها التي تعمل على السيرفر */
export default async function setup(): Promise<void> {
  const url = new URL(OWNER_URL);
  const name = url.pathname.slice(1);
  if (!name.endsWith("_test")) throw new Error("tests only run on a database ending in _test");
  url.pathname = "/postgres";
  const client = new Client({ connectionString: url.href });
  await client.connect();
  await client.query(`drop database if exists ${escapeIdentifier(name)} with (force)`);
  await client.query(`create database ${escapeIdentifier(name)}`);
  await client.end();
  await migrateDatabase(OWNER_URL, APP_URL);
}
