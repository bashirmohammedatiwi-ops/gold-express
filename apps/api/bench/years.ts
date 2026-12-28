/**
 * يضيف سنوات قديمة إلى قاعدة القياس، ثم يُعاد bench ويُقارن: pnpm --filter @dahab/api bench:years [نسخ]
 * كل نسخة نحو 2.7 مليون شحنة منتهية و4 غيغابايت.
 */
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { OWNER_URL } from "./env.ts";

const copies = Number(process.argv[2] ?? 3);
const sql = await readFile(new URL("./years.sql", import.meta.url), "utf8");

const owner = new Client({ connectionString: OWNER_URL });
await owner.connect();
await owner.query(`set session_replication_role = replica;
  set work_mem = '256MB'; set temp_buffers = '512MB'; set synchronous_commit = off`);
for (let copy = 1; copy <= copies; copy++) {
  const started = Date.now();
  await owner.query(sql);
  console.log(`${copy} of ${copies}, ${Math.round((Date.now() - started) / 1000)} s`);
}
await owner.query("vacuum analyze");
await owner.end();
