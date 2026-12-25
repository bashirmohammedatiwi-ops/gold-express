/** المستخدم كما تحتاجه قواعد الشحنة: ما يحق له، وفي أي فروع */
import type { Operator } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchesInScope } from "../../lib/scope.ts";

export async function operatorOf(tx: Tx, actor: Actor): Promise<Operator> {
  const { id, permissions } = actor;
  if (actor.scope === "company") return { id, permissions, branchIds: null };
  if (actor.scope === "branch") {
    return { id, permissions, branchIds: actor.branchId === null ? [] : [actor.branchId] };
  }
  const rows = await tx.select({ id: branches.id }).from(branches).where(branchesInScope(actor));
  return { id, permissions, branchIds: rows.map((branch) => branch.id) };
}
