import type {
  Branch,
  BranchCourier,
  branchCreateBody,
  branchUpdateBody,
  DayFlow,
  Overview,
  Region,
  Standing,
  Station,
  Status,
  stationCreateBody,
  stationUpdateBody,
} from "@dahab/shared";
import { GOVERNORATES, MFA_REQUIRED_ROLES, STATION_KIND_LABELS } from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import type { Db, Tx } from "../db/client.ts";
import { branchDays, branches, regions, shipments, stations, users } from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { changes, writeAudit } from "../lib/audit.ts";
import { invalidField, notFound } from "../lib/errors.ts";
import { branchesInScope, IS_LATE, IS_OPEN, inBranches, usersInScope } from "./scope.ts";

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

  // ─── المحطات ───
  listStations(actor: Actor): Promise<Station[]> {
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

  createStation(actor: Actor, input: z.output<typeof stationCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select()
        .from(branches)
        .where(and(eq(branches.id, input.branchId), branchesInScope(actor)));
      if (!branch) throw invalidField("branchId", "الفرع غير موجود");
      const [row] = await tx.insert(stations).values(input).returning();
      if (!row) throw new Error("insert returned no row");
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

  updateStation(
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

  /** عمل مندوبي الفرع اليوم */
  branchCouriers(actor: Actor, branchId: number): Promise<BranchCourier[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), branchesInScope(actor)));
      if (!branch) throw notFound("الفرع");
      const midnight = sql`date_trunc('day', now(), 'Asia/Baghdad')`;
      const today = tx
        .select({
          courierId: shipments.courierId,
          delivered: sql<number>`count(*)::int`.as("delivered"),
          collected: sql<number>`sum(${shipments.codAmount})`.mapWith(Number).as("collected"),
        })
        .from(shipments)
        .where(
          and(
            eq(shipments.currentBranchId, branchId),
            eq(shipments.status, "delivered"),
            sql`${shipments.statusChangedAt} >= ${midnight}`,
          ),
        )
        .groupBy(shipments.courierId)
        .as("today");
      const holding = tx
        .select({
          holderId: shipments.holderUserId,
          held: sql<number>`count(*)::int`.as("held"),
        })
        .from(shipments)
        .where(sql`${shipments.holderUserId} is not null`)
        .groupBy(shipments.holderUserId)
        .as("holding");
      return tx
        .select({
          id: users.id,
          fullName: users.fullName,
          phone: users.phone,
          holding: sql<number>`coalesce(${holding.held}, 0)`,
          deliveredToday: sql<number>`coalesce(${today.delivered}, 0)`,
          collectedToday: sql<number>`coalesce(${today.collected}, 0)`.mapWith(Number),
        })
        .from(users)
        .leftJoin(today, eq(today.courierId, users.id))
        .leftJoin(holding, eq(holding.holderId, users.id))
        .where(and(eq(users.branchId, branchId), eq(users.role, "courier"), users.isActive))
        .orderBy(desc(holding.held), asc(users.fullName));
    });
  }

  // ─── الرئيسية ───
  /** branchId ينزل من لوحة الشركة إلى لوحة فرع واحد */
  overview(actor: Actor, branchId?: number): Promise<Overview> {
    return this.#db.asActor(actor, async (tx) => {
      const own = and(branchesInScope(actor), branchId ? eq(branches.id, branchId) : undefined);
      const open = await this.#selectBranches(tx, own);
      if (branchId && open.length === 0) throw notFound("الفرع");
      const ids = open.map((b) => b.id);
      const inIds = (column: PgColumn) => (ids.length ? inArray(column, ids) : sql`false`);

      const today = sql`(now() at time zone 'Asia/Baghdad')::date`;
      const days = await tx
        .select({ isToday: sql<boolean>`${branchDays.day} = ${today}`, row: branchDays })
        .from(branchDays)
        .where(and(inIds(branchDays.branchId), sql`${branchDays.day} >= ${today} - 1`));

      const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
      const is = (status: Status) => count(sql`${shipments.status} = ${status}`);
      const standings = await tx
        .select({
          branchId: shipments.currentBranchId,
          fresh: is("new"),
          pickedUp: is("picked_up"),
          atWarehouse: is("at_warehouse"),
          inTransit: is("in_transit"),
          outForDelivery: is("out_for_delivery"),
          late: count(IS_LATE),
        })
        .from(shipments)
        .where(and(inIds(shipments.currentBranchId), IS_OPEN))
        .groupBy(shipments.currentBranchId);
      const unplaced = await tx
        .select({ branchId: shipments.originBranchId, n: sql<number>`count(*)::int` })
        .from(shipments)
        .where(and(isNull(shipments.areaId), IS_OPEN, inIds(shipments.originBranchId)))
        .groupBy(shipments.originBranchId);

      const standingOf = (id: number): Standing => {
        const row = standings.find((s) => s.branchId === id);
        return {
          fresh: row?.fresh ?? 0,
          pickedUp: row?.pickedUp ?? 0,
          atWarehouse: row?.atWarehouse ?? 0,
          inTransit: row?.inTransit ?? 0,
          outForDelivery: row?.outForDelivery ?? 0,
          late: row?.late ?? 0,
          needsArea: unplaced.find((u) => u.branchId === id)?.n ?? 0,
        };
      };
      const flow = (isToday: boolean): DayFlow => {
        const rows = days.filter((d) => d.isToday === isToday).map((d) => d.row);
        return sumFields(rows, DAY_FIELDS);
      };

      const [people] = await tx
        .select({
          active: sql<number>`count(*)::int`,
          couriers: count(sql`${users.role} = 'courier'`),
          withoutMfa: count(
            sql`${users.mfaEnabledAt} is null and ${inArray(users.role, [...MFA_REQUIRED_ROLES])}`,
          ),
          neverSignedIn: count(sql`${users.lastLoginAt} is null`),
        })
        .from(users)
        .where(
          and(
            branchId ? eq(users.branchId, branchId) : usersInScope(actor),
            eq(users.isActive, true),
          ),
        );

      const rows = open
        .filter((b) => b.isActive)
        .map((b) => {
          const day = days.find((d) => d.isToday && d.row.branchId === b.id)?.row;
          return {
            id: b.id,
            code: b.code,
            name: b.name,
            regionId: b.regionId,
            managerName: b.managerName,
            now: standingOf(b.id),
            deliveredToday: day?.delivered ?? 0,
            failedToday: day?.failed ?? 0,
            collectedToday: day?.collected ?? 0,
          };
        })
        .sort((a, b) => b.now.late - a.now.late || a.name.localeCompare(b.name, "ar"));
      return {
        today: flow(true),
        yesterday: flow(false),
        now: sumFields(ids.map(standingOf), [
          "fresh",
          "pickedUp",
          "atWarehouse",
          "inTransit",
          "outForDelivery",
          "late",
          "needsArea",
        ]),
        branches: rows,
        people: people ?? { active: 0, couriers: 0, withoutMfa: 0, neverSignedIn: 0 },
      };
    });
  }
}

const DAY_FIELDS = [
  "created",
  "outForDelivery",
  "delivered",
  "failed",
  "returned",
  "collected",
] as const;

function sumFields<K extends string>(rows: Record<K, number>[], keys: readonly K[]) {
  return Object.fromEntries(
    keys.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)]),
  ) as Record<K, number>;
}

const describeStation = (s: typeof stations.$inferSelect) => ({
  name: s.name,
  kind: STATION_KIND_LABELS[s.kind],
  address: s.address,
  isActive: s.isActive,
});
