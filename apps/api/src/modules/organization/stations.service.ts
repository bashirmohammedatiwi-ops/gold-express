/** المحطات: نقاط استلام ومراكز فرز داخل الفروع */
import {
  STATION_KIND_LABELS,
  type Station,
  type stationCreateBody,
  type stationUpdateBody,
} from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow } from "../../db/client.ts";
import { branches, shipments, stations, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope, inBranches } from "../../lib/scope.ts";

const describeStation = (s: typeof stations.$inferSelect) => ({
  name: s.name,
  kind: STATION_KIND_LABELS[s.kind],
  address: s.address,
  isActive: s.isActive,
});

export class StationsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<Station[]> {
    return this.#db.asActor(actor, (tx) =>
      tx
        .select({
          id: stations.id,
          branchId: stations.branchId,
          branchName: branches.name,
          name: stations.name,
          kind: stations.kind,
          address: stations.address,
          isActive: stations.isActive,
          staffCount: sql<number>`(select count(*)::int from ${users}
            where ${users.stationId} = ${stations.id} and ${users.isActive})`,
          shipmentCount: sql<number>`(select count(*)::int from ${shipments}
            where ${shipments.stationId} = ${stations.id})`,
        })
        .from(stations)
        .innerJoin(branches, eq(branches.id, stations.branchId))
        .where(inBranches(actor, stations.branchId))
        .orderBy(asc(branches.name), asc(stations.name)),
    );
  }

  create(actor: Actor, input: z.output<typeof stationCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.id, input.branchId), branchesInScope(actor)));
      if (!branch) throw invalidField("branchId", "الفرع غير موجود");
      const row = onlyRow(await tx.insert(stations).values(input).returning());
      await writeAudit(tx, meta, {
        actor,
        action: "station.created",
        entity: { id: row.id, label: row.name },
        branchId: row.branchId,
        after: { ...describeStation(row), branch: branch.name },
      });
      return { id: row.id };
    });
  }

  update(
    actor: Actor,
    id: number,
    input: z.output<typeof stationUpdateBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [before] = await tx
        .select()
        .from(stations)
        .where(and(eq(stations.id, id), inBranches(actor, stations.branchId)))
        .for("update");
      if (!before) throw notFound("المحطة");
      const diff = changes(describeStation(before), describeStation({ ...before, ...input }));
      if (!diff) return;
      await tx.update(stations).set(input).where(eq(stations.id, id));
      await writeAudit(tx, meta, {
        actor,
        action: "station.updated",
        entity: { id, label: input.name ?? before.name },
        branchId: before.branchId,
        ...diff,
      });
    });
  }
}
