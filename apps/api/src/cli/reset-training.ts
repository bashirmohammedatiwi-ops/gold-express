/**
 * يعيد نسخة التدريب إلى بدايتها: pnpm training:reset
 * القاعدة الجديدة تُبنى بجانب القديمة ثم تحل محلها، فلا يتوقف المتدربون إلا لحظة.
 */
import { Client, escapeIdentifier } from "pg";
import { loadConfig } from "../config.ts";
import { migrateDatabase } from "../db/migrate.ts";
import { requireEnv } from "./env.ts";
import { claimFolder, clearOlder } from "./training-folder.ts";

/** أرقام شحناتها تبدأ بتسعة والحقيقية بواحد، فملصق تدريب لا يُمسح مكان شحنة حقيقية */
const FIRST_SHIPMENT = 800_000_000;
const FIRST_BAG = 800_000;

const withName = (address: string, name: string): string => {
  const url = new URL(address);
  url.pathname = `/${name}`;
  return url.href;
};

async function connected<T>(address: string, run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: address });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** على القاعدة التي تُبنى، قبل أن يصل جدول العلامة إليها. إذا توقف الأمر وسطه يعرفها بعده */
const BUILDING = "training copy being built";

/** ما بعد هذا الفحص حذف قاعدة كاملة */
async function assertTraining(name: string): Promise<void> {
  const [found] = await connected(withName(ownerUrl, "postgres"), async (client) => {
    const { rows } = await client.query<{ note: string | null }>(
      `select shobj_description(oid, 'pg_database') as note from pg_database where datname = $1`,
      [name],
    );
    return rows;
  });
  if (!found || found.note === BUILDING) return;
  const isTraining = await connected(withName(ownerUrl, name), async (client) => {
    const { rows } = await client.query<{ found: string | null }>(
      "select to_regclass('training_database') as found",
    );
    if (!rows[0]?.found) return false;
    return (await client.query("select 1 from training_database")).rowCount === 1;
  });
  if (!isTraining) throw new Error(`${name} is not a training database. Nothing was deleted`);
}

if (process.env.TRAINING !== "true") throw new Error("set TRAINING=true to reset training");
requireEnv("TRAINING_PASSWORD");
const ownerUrl = requireEnv("MIGRATION_DATABASE_URL");
const appUrl = requireEnv("DATABASE_URL");
const nameOf = (address: string) => decodeURIComponent(new URL(address).pathname.slice(1));
const name = nameOf(ownerUrl);
if (nameOf(appUrl) !== name) throw new Error("both addresses must name the same database");
const next = `${name}_next`;
await assertTraining(name);
await assertTraining(next);
const { FILES_DIR, PHOTOS_DIR } = loadConfig();
const folders = [FILES_DIR, PHOTOS_DIR];
for (const folder of folders) await claimFolder(folder);
const startedAt = new Date();

await connected(withName(ownerUrl, "postgres"), async (client) => {
  await client.query(`drop database if exists ${escapeIdentifier(next)} with (force)`);
  await client.query(`create database ${escapeIdentifier(next)}`);
  await client.query(`comment on database ${escapeIdentifier(next)} is '${BUILDING}'`);
});
const nextOwner = withName(ownerUrl, next);
await migrateDatabase(nextOwner, withName(appUrl, next));
await connected(nextOwner, async (client) => {
  await client.query("insert into training_database values (true)");
  await client.query("select setval('shipment_number_seq', $1), setval('bag_code_seq', $2)", [
    FIRST_SHIPMENT,
    FIRST_BAG,
  ]);
});
Object.assign(process.env, {
  MIGRATION_DATABASE_URL: nextOwner,
  DATABASE_URL: withName(appUrl, next),
});
await import("./seed.ts");
await connected(withName(ownerUrl, "postgres"), async (client) => {
  await client.query(`drop database if exists ${escapeIdentifier(name)} with (force)`);
  await client.query(
    `alter database ${escapeIdentifier(next)} rename to ${escapeIdentifier(name)}`,
  );
  await client.query(`comment on database ${escapeIdentifier(name)} is null`);
});
for (const folder of folders) await clearOlder(folder, startedAt);
console.log(`${name} is new again`);
