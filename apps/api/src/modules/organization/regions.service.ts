/** الأقاليم */
import type { Region } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { type Db, onlyRow } from "../../db/client.ts";
import { branches, regions } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";

export class RegionsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<Region[]> {
    return this.#db.asActor(actor, (tx) => {
      const ownRegion = actor.scope === "branch" ? actor.branchRegionId : actor.regionId;
      // فرع بلا إقليم لا يرى أي إقليم
      const visible = ownRegion === null ? sql`false` : eq(regions.id, ownRegion);
      return tx
        .select({
          id: regions.id,
          name: regions.name,
          isActive: regions.isActive,
          branchCount: sql<number>`(select count(*)::int from branches b where b.region_id = "regions"."id")`,
        })
        .from(regions)
        .where(actor.scope === "company" ? undefined : visible)
        .orderBy(asc(regions.name));
    });
  }

  create(actor: Actor, name: string, meta: RequestMeta): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const row = onlyRow(await tx.insert(regions).values({ name }).returning());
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

  update(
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
      if (before.isActive && !next.isActive) {
        const [open] = await tx
          .select({ name: branches.name })
          .from(branches)
          .where(and(eq(branches.regionId, id), branches.isActive))
          .limit(1);
        if (open) {
          throw new AppError(
            409,
            "region_in_use",
            `في الإقليم فروع تعمل، منها ${open.name}. انقلها إلى إقليم آخر أو أوقفها أولاً`,
          );
        }
      }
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
}
