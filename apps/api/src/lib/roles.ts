/** الأدوار في الاستعلامات: من يستطيع ماذا */
import type { Permission } from "@dahab/shared";
import { eq, inArray, type SQL, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../db/client.ts";
import { roles, users } from "../db/schema/index.ts";

/** مستخدمون يملك دورهم هذه الصلاحية */
export const holdersOf = (permission: Permission): SQL =>
  sql`${users.role} in (select key from ${roles} where ${permission} = any (permissions))`;

export const mustUseMfa: SQL = sql`${users.role} in (select key from ${roles} where requires_mfa)`;

export const isStaff: SQL = sql`${users.role} in (select key from ${roles} where is_staff)`;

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
