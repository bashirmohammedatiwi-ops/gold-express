import type { Branch, branchCreateBody, branchUpdateBody, Overview, Region } from "@dahab/shared";
import { GOVERNORATES, MFA_REQUIRED_ROLES } from "@dahab/shared";
import { and, asc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../db/client.ts";
import { branches, regions, users } from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { changes, writeAudit } from "../lib/audit.ts";
import { invalidField, notFound } from "../lib/errors.ts";
import { branchesInScope, usersInScope } from "./scope.ts";

type BranchRow = typeof branches.$inferSelect;

async function regionName(tx: Tx, id: number | null): Promise<string | null> {
  if (id === null) return null;
  const [row] = await tx.select({ name: regions.name }).from(regions).where(eq(regions.id, id));
  if (!row) throw invalidField("regionId", "الإقليم غير موجود");
  return row.name;
}

const describeBranch = (b: BranchRow, region: string | null) => ({
  code: b.code,
  name: b.name,
  governorate: GOVERNORATES[b.governorate],
  region,
  phone: b.phone,
  address: b.address,
  isActive: b.isActive,
});

export class OrgService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  // ─── الأقاليم ───
  listRegions(actor: Actor): Promise<Region[]> {
    return this.#db.asActor(actor, (tx) => {
      const ownRegion = actor.scope === "branch" ? actor.branchRegionId : actor.regionId;
      return tx
        .select({
          id: regions.id,
          name: regions.name,
          isActive: regions.isActive,
          branchCount: sql<number>`(select count(*)::int from branches b where b.region_id = "regions"."id")`,
        })
        .from(regions)
        .where(actor.scope === "company" ? undefined : eq(regions.id, ownRegion ?? 0))
        .orderBy(asc(regions.name));
    });
  }

  createRegion(actor: Actor, name: string, meta: RequestMeta): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx.insert(regions).values({ name }).returning();
      if (!row) throw new Error("insert returned no row");
      await writeAudit(tx, meta, {
        actor,
        action: "region.created",
        entity: { id: row.id, label: row.name },
        regionId: row.id,
        after: { name: row.name },
      });
      return { id: row.id };
    });
  }

  updateRegion(
    actor: Actor,
    id: number,
    input: { name?: string | undefined; isActive?: boolean | undefined },
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [before] = await tx.select().from(regions).where(eq(regions.id, id)).for("update");
      if (!before) throw notFound("الإقليم");
      const next = { name: input.name ?? before.name, isActive: input.isActive ?? before.isActive };
      const diff = changes({ name: before.name, isActive: before.isActive }, next);
      if (!diff) return;
      await tx.update(regions).set(next).where(eq(regions.id, id));
      await writeAudit(tx, meta, {
        actor,
        action: "region.updated",
        entity: { id, label: next.name },
        regionId: id,
        ...diff,
      });
    });
  }

  // ─── الفروع ───
  listBranches(actor: Actor): Promise<Branch[]> {
    return this.#db.asActor(actor, (tx) => this.#selectBranches(tx, branchesInScope(actor)));
  }

  #selectBranches(tx: Tx, where: SQL | undefined): Promise<Branch[]> {
    return tx
      .select({
        id: branches.id,
        code: branches.code,
        name: branches.name,
        governorate: branches.governorate,
        regionId: branches.regionId,
        regionName: regions.name,
        phone: branches.phone,
        address: branches.address,
        isActive: branches.isActive,
        managerName: sql<string | null>`(select ${users.fullName} from ${users}
          where ${users.branchId} = ${branches.id} and ${users.role} = 'branch_manager'
            and ${users.isActive} order by ${users.createdAt} limit 1)`,
        staffCount: sql<number>`(select count(*)::int from ${users}
          where ${users.branchId} = ${branches.id} and ${users.isActive}
            and ${users.role} <> 'merchant')`,
      })
      .from(branches)
      .leftJoin(regions, eq(regions.id, branches.regionId))
      .where(where)
      .orderBy(asc(branches.name));
  }

  createBranch(
    actor: Actor,
    input: z.output<typeof branchCreateBody>,
    meta: RequestMeta,
  ): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const region = await regionName(tx, input.regionId);
      const [row] = await tx.insert(branches).values(input).returning();
      if (!row) throw new Error("insert returned no row");
      await writeAudit(tx, meta, {
        actor,
        action: "branch.created",
        entity: { id: row.id, label: row.name },
        branchId: row.id,
        after: describeBranch(row, region),
      });
      return { id: row.id };
    });
  }

  updateBranch(
    actor: Actor,
    id: number,
    input: z.output<typeof branchUpdateBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [before] = await tx.select().from(branches).where(eq(branches.id, id)).for("update");
      if (!before) throw notFound("الفرع");
      if (Object.keys(input).length === 0) return;
      const [after] = await tx.update(branches).set(input).where(eq(branches.id, id)).returning();
      if (!after) throw notFound("الفرع");
      const diff = changes(
        describeBranch(before, await regionName(tx, before.regionId)),
        describeBranch(after, await regionName(tx, after.regionId)),
      );
      if (!diff) return;
      await writeAudit(tx, meta, {
        actor,
        action: "branch.updated",
        entity: { id, label: after.name },
        branchId: id,
        ...diff,
      });
    });
  }

  // ─── الرئيسية ───
  overview(actor: Actor): Promise<Overview> {
    return this.#db.asActor(actor, async (tx) => {
      const [people] = await tx
        .select({
          active: sql<number>`count(*)::int`,
          couriers: sql<number>`count(*) filter (where ${users.role} = 'courier')::int`,
          withoutMfa: sql<number>`count(*) filter (where ${users.mfaEnabledAt} is null
            and ${inArray(users.role, [...MFA_REQUIRED_ROLES])})::int`,
          neverSignedIn: sql<number>`count(*) filter (where ${users.lastLoginAt} is null)::int`,
        })
        .from(users)
        .where(and(usersInScope(actor), eq(users.isActive, true)));
      const open = await this.#selectBranches(
        tx,
        and(branchesInScope(actor), eq(branches.isActive, true)),
      );
      return {
        activeBranches: open.length,
        activeUsers: people?.active ?? 0,
        activeCouriers: people?.couriers ?? 0,
        branchesWithoutManager: open
          .filter((b) => b.managerName === null)
          .map(({ id, name }) => ({ id, name })),
        usersWithoutMfa: people?.withoutMfa ?? 0,
        usersNeverSignedIn: people?.neverSignedIn ?? 0,
      };
    });
  }
}
