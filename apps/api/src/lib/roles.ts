/** الأدوار في الاستعلامات: من يستطيع ماذا */
import type { Permission } from "@dahab/shared";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { onlyRow, type Tx } from "../db/client.ts";
import { roles, users } from "../db/schema/index.ts";

/** دور في هذا العمود يملك كل هذه الصلاحيات */
export const roleHas = (role: PgColumn, permissions: readonly Permission[]): SQL =>
  sql`${role} in (select key from ${roles} where ${and(
    ...permissions.map((permission) => sql`${permission} = any (permissions)`),
  )})`;

/** مستخدمون يملك دورهم هذه الصلاحية. من يغطي فرعاً يُسأل عنه بـ worksInBranch */
export const holdersOf = (permission: Permission): SQL => roleHas(users.role, [permission]);

export const mustUseMfa: SQL = sql`${users.role} in (select key from ${roles} where requires_mfa)`;

/** دور مستخدم موجود، فالمفتاح الأجنبي يضمن وجوده */
export const roleOf = async (tx: Tx, user: { role: string }) =>
  onlyRow(await tx.select().from(roles).where(eq(roles.key, user.role)));

export const labelsOf = async (tx: Tx, keys: readonly string[]): Promise<string[]> => {
  if (keys.length === 0) return [];
  const rows = await tx
    .select({ label: roles.label })
    .from(roles)
    .where(inArray(roles.key, [...keys]))
    .orderBy(roles.label);
  return rows.map((row) => row.label);
};
