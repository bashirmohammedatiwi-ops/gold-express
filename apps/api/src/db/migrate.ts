import { DEFAULT_ROLES } from "@dahab/shared";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, escapeIdentifier, escapeLiteral } from "pg";
import { roleScopes, roles } from "./schema/index.ts";

const MIGRATIONS = new URL("../../migrations", import.meta.url).pathname;

/** الدور الموجود لا يُمس، فتبقى تعديلات الإدارة عليه */
async function addDefaultRoles(client: Client): Promise<void> {
  const db = drizzle(client);
  await db.transaction(async (tx) => {
    const added = await tx
      .insert(roles)
      .values(
        DEFAULT_ROLES.map(({ scopes: _, permissions, grants, ...role }) => ({
          ...role,
          permissions: [...permissions],
          grants: [...grants],
        })),
      )
      .onConflictDoNothing()
      .returning({ key: roles.key });
    const keys = new Set(added.map((role) => role.key));
    const scopes = DEFAULT_ROLES.filter((role) => keys.has(role.key)).flatMap((role) =>
      role.scopes.map((scope) => ({ role: role.key, scope })),
    );
    if (scopes.length > 0) await tx.insert(roleScopes).values(scopes);
  });
}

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
    await addDefaultRoles(client);
  } finally {
    await client.end();
  }
}
