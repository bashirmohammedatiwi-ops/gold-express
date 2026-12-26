/**
 * قاعدة بحجم الهدف لقياس السرعة: pnpm --filter @dahab/api bench:fill [أيام] [شحنات في اليوم]
 * ومعها تاجر كبير له ثلاث سنوات من الشحنات، وسنة من القضايا والتذاكر والمتابعة.
 * تُحذف قاعدة القياس السابقة وتُبنى من جديد. الأسماء والأرقام مخترعة.
 */
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { addMoneyHistory } from "../src/cli/demo/money-history.ts";
import { addShipmentDays } from "../src/cli/demo/shipment-days.ts";
import { migrateDatabase } from "../src/db/migrate.ts";
import { APP_URL, OWNER_URL, SERVER_URL } from "./env.ts";

const days = Number(process.argv[2] ?? 20);
const perDay = Number(process.argv[3] ?? 150_000);

const server = new Client({ connectionString: SERVER_URL });
await server.connect();
await server.query("drop database if exists dahab_bench with (force)");
await server.query("create database dahab_bench");
await server.end();
await migrateDatabase(OWNER_URL, APP_URL);

const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
await owner.query(await readFile(new URL("./company.sql", import.meta.url), "utf8"));
// البيانات من توليدنا وفُحصت في seed، فلا نعيد فحص الروابط على 15 مليون حركة
await owner.query(`set session_replication_role = replica;
  set work_mem = '256MB'; set temp_buffers = '512MB'; set synchronous_commit = off`);
const started = Date.now();
await addShipmentDays(owner, days, perDay);
await owner.query(await readFile(new URL("./big-merchant.sql", import.meta.url), "utf8"));
await addMoneyHistory(owner);
await owner.query(await readFile(new URL("./big-money.sql", import.meta.url), "utf8"));
await owner.query(await readFile(new URL("./problems.sql", import.meta.url), "utf8"));
await owner.query(await readFile(new URL("./advances.sql", import.meta.url), "utf8"));
await owner.query(await readFile(new URL("./handovers.sql", import.meta.url), "utf8"));
console.log(`${days * perDay} shipments in ${Math.round((Date.now() - started) / 1000)} s`);
await owner.query("vacuum analyze");
await owner.end();
