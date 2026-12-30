/** تشغيل محلي بقاعدة مؤقتة تخص هذه العملية وحدها. لا يستعمل قاعدة bench:fill. */
import { randomUUID } from "node:crypto";
import { Client, escapeIdentifier } from "pg";
import { migrateDatabase } from "../src/db/migrate.ts";

const full = process.argv[2] === "--full";
if (process.argv.length > (full ? 3 : 2)) throw new Error("bench:pilot [--full]");
const name = `dahab_pilot_${randomUUID().replaceAll("-", "")}`;
process.env.BENCH_DATABASE = name;
const { SERVER_URL, OWNER_URL, APP_URL } = await import("./env.ts");
const url = new URL(SERVER_URL);
const host = decodeURIComponent(url.hostname);
if (
  !["postgres:", "postgresql:"].includes(url.protocol) ||
  url.search ||
  !(["localhost", "127.0.0.1", "[::1]"].includes(host) || host.startsWith("/"))
) {
  throw new Error("bench:pilot requires local PostgreSQL without connection options");
}
url.pathname = "/postgres";
const server = new Client({ connectionString: url.href });
await server.connect();
try {
  await server.query(`create database ${escapeIdentifier(name)}`);
  try {
    await migrateDatabase(OWNER_URL, APP_URL);
    const { closeAll } = await import("./harness.ts");
    try {
      const { runPilot } = await import("./rush/pilot.ts");
      await runPilot(full);
    } finally {
      await closeAll();
    }
  } finally {
    await server.query(`drop database ${escapeIdentifier(name)} with (force)`);
  }
} finally {
  await server.end();
}
