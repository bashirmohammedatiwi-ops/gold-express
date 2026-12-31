/**
 * تجربة مستقلة بلا حسابات حقيقية أو خدمة تخزين خارجية. النسخة الكاملة قبل أول شحنة،
 * وكل ما يأتي بعدها يعتمد على أرشيف PostgreSQL. لا يرى التطبيق سوى مقبس التجربة الخاص.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { Client } from "pg";
import { migrateDatabase } from "../src/db/migrate.ts";
import { restoreOptions } from "./rush/pilot-mode.ts";

const { mode, http } = restoreOptions();
// لا نرث عنوان قاعدة أو إعداد مستودع نسخ عبر بيئة المشغّل.
for (const key of Object.keys(process.env)) {
  if (key.startsWith("PG") || key.startsWith("BENCH_")) delete process.env[key];
}
const binEnv = { PATH: process.env.PATH, LANG: "C" };
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, {
    env: binEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
assert.match(run("postgres", "--version"), /PostgreSQL\) 18\./);
console.log(run("pgbackrest", "version").trim());
const root = realpathSync(mkdtempSync("/tmp/dahab-restore-"));
assert.match(root, /^\/(private\/)?tmp\/dahab-restore-[A-Za-z0-9]+$/);
const original = `${root}/original`;
const copy = `${root}/recovered`;
const config = `${root}/pgbackrest.conf`;
const port = 55483;
const backup = (...args: string[]) =>
  run("pgbackrest", `--config=${config}`, "--stanza=pilot", ...args);
const admin = `postgres://postgres@${encodeURIComponent(root)}:${port}/postgres`;
process.env.BENCH_SERVER_URL = admin;
process.env.BENCH_DATABASE = "dahab_rehearsal";
const { OWNER_URL, APP_URL } = await import("./env.ts");

function start(folder: string) {
  run("pg_ctl", "-D", folder, "-w", "-t", "180", "-l", `${folder}.log`, "start");
}
function stop(folder: string) {
  if (existsSync(`${folder}/postmaster.pid`))
    run("pg_ctl", "-D", folder, "-m", "fast", "-w", "stop");
}

async function prepare() {
  run("initdb", "-D", original, "-U", "postgres", "--locale=C", "-E", "UTF8", "-A", "trust");
  writeFileSync(
    config,
    `[global]
repo1-path=${root}/repo
repo1-retention-full=1
repo1-bundle=y
repo1-block=y
log-level-file=off
lock-path=${root}/locks
spool-path=${root}/spool
start-fast=y
archive-timeout=60
[pilot]
pg1-path=${original}
pg1-socket-path=${root}
pg1-port=${port}
pg1-user=postgres
`,
  );
  appendFileSync(
    `${original}/postgresql.conf`,
    `
listen_addresses=''
port=${port}
unix_socket_directories='${root}'
archive_mode=on
archive_command='pgbackrest --config=${config} --stanza=pilot archive-push "%p"'
`,
  );
  start(original);
  backup("stanza-create");
  const server = new Client({ connectionString: admin });
  await server.connect();
  try {
    await server.query("create database dahab_rehearsal");
  } finally {
    await server.end();
  }
  await migrateDatabase(OWNER_URL, APP_URL);
}

const tables = {
  shipments: "id",
  shipment_events: "id,at",
  merchant_dues: "id",
  cash_closings: "id",
  accounts: "id",
  ledger_entries: "id,at",
  ledger_lines: "entry_id,at,position",
  system_signs: "key",
};

/** نقارن كل صف، بترتيب مفتاحه. القراءة على دفعات فلا نحتاج ذاكرة تسع كل الشحنات. */
async function snapshot(client: Client) {
  await client.query("begin isolation level repeatable read read only");
  try {
    const check = readFileSync(
      new URL("../../../deploy/production/db/verify-restored.sql", import.meta.url),
      "utf8",
    );
    const { rows } = await client.query(check);
    assert.deepEqual(rows, [
      { account_mismatches: "0", entry_mismatches: "0", delivery_mismatches: "0" },
    ]);
    const summary: Record<string, { count: number; digest: string }> = {};
    for (const [table, order] of Object.entries(tables)) {
      const hash = createHash("sha256");
      let count = 0;
      await client.query(
        `declare records cursor for select to_jsonb(t)::text as line from ${table} t order by ${order}`,
      );
      while (true) {
        const { rows } = await client.query<{ line: string }>("fetch forward 500 from records");
        if (!rows.length) break;
        count += rows.length;
        for (const row of rows) hash.update(row.line).update("\n");
      }
      await client.query("close records");
      assert.ok(count > 0, table);
      summary[table] = { count, digest: hash.digest("hex") };
    }
    return summary;
  } finally {
    await client.query("rollback");
  }
}

async function exercise() {
  const { owner, closeAll, SECRETS_KEY } = await import("./harness.ts");
  try {
    const { runPilot } = await import("./rush/pilot.ts");
    const fullBackup = () => backup("--type=full", "backup");
    if (http) {
      const { withPilotHttp, pilotHost } = await import("./rush/pilot-http.ts");
      await withPilotHttp(
        () => pilotHost(APP_URL, SECRETS_KEY),
        (send) => runPilot(mode, fullBackup, send),
      );
    } else {
      await runPilot(mode, fullBackup);
    }
    await owner.query(
      "insert into system_signs(key,ok_at) values ('restore_mark',clock_timestamp())",
    );
    backup("check");
    return await snapshot(owner);
  } finally {
    await closeAll();
  }
}

async function recover() {
  const began = performance.now();
  backup(`--pg1-path=${copy}`, "--archive-mode=off", "restore");
  start(copy);
  const client = new Client({ connectionString: OWNER_URL });
  await client.connect();
  try {
    while ((await client.query("select pg_is_in_recovery() as waiting")).rows[0].waiting) {
      if (performance.now() - began > 180_000) throw new Error("restore timed out");
      await pause(100);
    }
    assert.equal((await client.query("show data_directory")).rows[0].data_directory, copy);
    const restoredMs = Math.round(performance.now() - began);
    const actual = await snapshot(client);
    return { actual, restoredMs };
  } finally {
    await client.end();
  }
}

try {
  await prepare();
  const expected = await exercise();
  stop(original);
  const { actual, restoredMs } = await recover();
  assert.deepEqual(actual, expected);
  const counts = Object.fromEntries(Object.entries(actual).map(([key, { count }]) => [key, count]));
  console.log(JSON.stringify({ restoredMs, counts, verified: true }));
} catch (error) {
  for (const file of [`${original}.log`, `${copy}.log`]) {
    if (existsSync(file))
      console.error(readFileSync(file, "utf8").split("\n").slice(-10).join("\n"));
  }
  throw error;
} finally {
  stop(copy);
  stop(original);
  rmSync(root, { recursive: true, force: true });
}
