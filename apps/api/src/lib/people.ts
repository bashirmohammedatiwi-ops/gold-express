/** موظف تخصه شكوى أو خسارة: اسمه، وفرعه، وهل هو مدير فلا يقرر فيه فرعه ولا إقليمه */
import { and, eq, type SQL } from "drizzle-orm";
import type { Tx } from "../db/client.ts";
import { roles, users } from "../db/schema/index.ts";
import { holdersOf } from "./roles.ts";

export interface Person {
  id: string;
  fullName: string;
  role: string;
  branchId: number | null;
  isManager: boolean;
}

export async function findPerson(
  tx: Tx,
  id: string,
  scope: SQL | undefined,
): Promise<Person | undefined> {
  const [person] = await tx
    .select({
      id: users.id,
      fullName: users.fullName,
      role: roles.label,
      branchId: users.branchId,
      isManager: holdersOf("cases.decide").mapWith(Boolean),
    })
    .from(users)
    .innerJoin(roles, eq(roles.key, users.role))
    .where(and(eq(users.id, id), scope));
  return person;
}
