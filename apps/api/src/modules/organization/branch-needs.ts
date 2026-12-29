/** ما ينقص فرعاً قبل أن يبدأ */
import type { BranchNeed, BranchNeeds, Permission } from "@dahab/shared";
import { and, eq, or, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow } from "../../db/client.ts";
import { areas, branches, branchRoutes, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { holdersOf } from "../../lib/roles.ts";
import { branchesInScope } from "../../lib/scope.ts";

export const branchNeeds = (db: Db, actor: Actor, id: number): Promise<BranchNeeds> =>
  db.asActor(actor, async (tx) => {
    const [branch] = await tx
      .select()
      .from(branches)
      .where(and(eq(branches.id, id), branchesInScope(actor)));
    if (!branch) throw notFound("الفرع");
    // نعم أو لا عن فرع يراه، ولو لم يكن له أن يرى موظفيه أو الأسعار
    return elevated(tx, async () => {
      const has = (permission: Permission): SQL<boolean> =>
        sql`coalesce(bool_or(${holdersOf(permission)}), false)`;
      const staff = onlyRow(
        await tx
          .select({
            manager: has("users.write"),
            store: has("shipments.store"),
            cashier: has("cash.receive"),
            courier: has("shipments.carry"),
          })
          .from(users)
          .where(and(eq(users.branchId, id), users.isActive)),
      );
      const ways = await tx
        .select({ from: branchRoutes.fromBranchId })
        .from(branchRoutes)
        .where(
          and(
            branchRoutes.isActive,
            or(eq(branchRoutes.fromBranchId, id), eq(branchRoutes.toBranchId, id)),
          ),
        );
      const waiting = sql.param(branch.areasAtOpening);
      const { rows } = await tx.execute<{ own: number; waiting: number; unpriced: number }>(sql`
        select count(*) filter (where a.branch_id = ${id})::int as own,
          count(*) filter (where a.branch_id <> ${id})::int as waiting,
          count(*) filter (where p.fee is null)::int as unpriced
        from ${areas} a
        left join lateral price_for(null, null, null, null, a.id, now()) p on true
        where a.is_active and (a.branch_id = ${id} or a.id = any (${waiting}::int[]))`);
      const { own, waiting: awaited, unpriced } = onlyRow(rows);
      const isDone: Record<BranchNeed, boolean> = {
        ...staff,
        routes: ways.some(({ from }) => from === id) && ways.some(({ from }) => from !== id),
        areas: own + awaited > 0,
        prices: own + awaited > 0 && unpriced === 0,
        phone: branch.phone !== null,
        emergency: branch.emergencyPhone !== null,
      };
      const missing = (Object.keys(isDone) as BranchNeed[]).filter((need) => !isDone[need]);
      return { missing, areasAtOpening: branch.areasAtOpening, areas: own, unpriced };
    });
  });
