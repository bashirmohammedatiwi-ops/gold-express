/**
 * قاعدة بحجم الهدف لقياس السرعة: pnpm --filter @dahab/api bench:fill [أيام] [شحنات في اليوم]
 * ومعها تاجر كبير له ثلاث سنوات من الشحنات، وسنة من القضايا والتذاكر والمتابعة.
 * تُحذف قاعدة القياس السابقة وتُبنى من جديد. الأسماء والأرقام مخترعة.
 * BENCH_DATABASE يغيّر اسمها: bench:fill 3 3000 في قاعدة أخرى يفحص ملفات البيانات في دقيقة.
 */
import { readFile } from "node:fs/promises";
import { Client, escapeIdentifier } from "pg";
import { addMoneyHistory } from "../src/cli/demo/money-history.ts";
import { addBranchWork, addShipmentDays } from "../src/cli/demo/shipment-days.ts";
import { migrateDatabase } from "../src/db/migrate.ts";
import { APP_URL, OWNER_URL, SERVER_URL } from "./env.ts";

const days = Number(process.argv[2] ?? 20);
const perDay = Number(process.argv[3] ?? 150_000);

const name = escapeIdentifier(new URL(OWNER_URL).pathname.slice(1));
const server = new Client({ connectionString: SERVER_URL });
await server.connect();
await server.query(`drop database if exists ${name} with (force)`);
await server.query(`create database ${name}`);
await server.end();
await migrateDatabase(OWNER_URL, APP_URL);

const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
await owner.query(await readFile(new URL("./company.sql", import.meta.url), "utf8"));
// البيانات من توليدنا وفُحصت في seed، فلا نعيد فحص الروابط على 15 مليون حركة
await owner.query(`set session_replication_role = replica;
  set work_mem = '256MB'; set temp_buffers = '512MB'; set synchronous_commit = off`);
const started = Date.now();
const run = async (file: string) =>
  owner.query(await readFile(new URL(`./${file}.sql`, import.meta.url), "utf8"));
// الأقدم أولاً: أرقام الشحنات تتبع أيامها كما في الحقيقة، وعليه تعتمد قراءة الأيام
await run("big-merchant");
await addShipmentDays(owner, days, perDay);
await addBranchWork(owner);
await run("repeats");
await addMoneyHistory(owner);
for (const file of [
  "big-money",
  "problems",
  "advances",
  "handovers",
  "branch-days",
  "owners",
  "outside",
  "office",
])
  await run(file);
console.log(`${days * perDay} shipments in ${Math.round((Date.now() - started) / 1000)} s`);
await owner.query("vacuum analyze");
await owner.end();
