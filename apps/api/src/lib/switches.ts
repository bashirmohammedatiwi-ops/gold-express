/** هل يعمل القسم الاختياري؟ مفتاح الفرع يغلب مفتاح الشركة، وبلا مفتاح لا يعمل */
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { Tx } from "../db/client.ts";
import { moduleSwitches } from "../db/schema/index.ts";
import type { Actor } from "./actor.ts";
import { inBranches } from "./scope.ts";

export async function isModuleOnAt(tx: Tx, module: string, branchId: number): Promise<boolean> {
  const [nearest] = await tx
    .select({ enabled: moduleSwitches.enabled })
    .from(moduleSwitches)
    .where(
      and(
        eq(moduleSwitches.module, module),
        or(eq(moduleSwitches.branchId, branchId), isNull(moduleSwitches.branchId)),
      ),
    )
    .orderBy(sql`${moduleSwitches.branchId} nulls last`)
    .limit(1);
  return nearest?.enabled ?? false;
}

/** لمن نطاقه أوسع من فرع: يعمل القسم عنده إذا كان يعمل في أي مكان ضمن نطاقه */
export async function isModuleOnFor(tx: Tx, module: string, actor: Actor): Promise<boolean> {
  if (actor.branchId !== null) return isModuleOnAt(tx, module, actor.branchId);
  const [on] = await tx
    .select({ id: moduleSwitches.id })
    .from(moduleSwitches)
    .where(
      and(
        eq(moduleSwitches.module, module),
        eq(moduleSwitches.enabled, true),
        or(
          isNull(moduleSwitches.branchId),
          inBranches(actor, moduleSwitches.branchId) ?? sql`true`,
        ),
      ),
    )
    .limit(1);
  return on !== undefined;
}
