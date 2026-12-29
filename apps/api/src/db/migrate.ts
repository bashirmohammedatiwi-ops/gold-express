import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, escapeIdentifier, escapeLiteral } from "pg";
import { upgradeDefaultRoles } from "./default-roles.ts";
import * as schema from "./schema/index.ts";

const MIGRATIONS = new URL("../../migrations", import.meta.url).pathname;

/** ينشئ حساب التطبيق المحدود إذا لم يكن موجوداً، ثم يطبق الترحيلات بحساب المالك */
export async function migrateDatabase(ownerUrl: string, appUrl: string): Promise<void> {
  const app = new URL(appUrl);
  const role = decodeURIComponent(app.username);
  if (role !== "dahab_app") throw new Error("DATABASE_URL must use the dahab_app account");

  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    // قفل حتى لا يعمل ترحيلان معاً عند تشغيل سيرفرين
    await client.query("select pg_advisory_lock(727001)");
    const { rowCount } = await client.query("select 1 from pg_roles where rolname = $1", [role]);
    if (!rowCount) {
      const password = escapeLiteral(decodeURIComponent(app.password));
      await client.query(`create role ${escapeIdentifier(role)} login password ${password}`);
    }
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS });
    await client.query("select ensure_partitions(current_date, 24)");
    await drizzle(client, { schema }).transaction((tx) => upgradeDefaultRoles(tx));
  } finally {
    await client.end();
  }
}
