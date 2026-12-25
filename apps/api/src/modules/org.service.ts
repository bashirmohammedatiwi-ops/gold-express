import type {
  Branch,
  BranchBoard,
  BranchCourier,
  BranchFilter,
  branchBoardQuery,
  branchCreateBody,
  branchUpdateBody,
  Overview,
  overviewQuery,
  Region,
  Standing,
  Station,
  Status,
  stationCreateBody,
  stationUpdateBody,
} from "@dahab/shared";
import {
  can,
  GOVERNORATES,
  MFA_REQUIRED_ROLES,
  STATION_KIND_LABELS,
  WEEK_DAYS,
} from "@dahab/shared";
import { and, asc, desc, eq, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../db/client.ts";
import {
  auditLog,
  branchDays,
  branches,
  regions,
  shipments,
  stations,
  users,
} from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { changes, writeAudit } from "../lib/audit.ts";
import { AppError, invalidField, notFound } from "../lib/errors.ts";
import {
  auditInScope,
  branchesInScope,
  escapeLike,
  IS_LATE,
  IS_OPEN,
  inBranches,
  usersInScope,
} from "./scope.ts";

type BranchRow = typeof branches.$inferSelect;

/** القفل يمنع إيقاف الإقليم بينما يُضاف إليه فرع */
async function assertRegionOpen(tx: Tx, id: number | null): Promise<void> {
  if (id === null) return;
  const [row] = await tx.select().from(regions).where(eq(regions.id, id)).for("share");
  if (!row?.isActive) throw invalidField("regionId", "الإقليم غير موجود أو متوقف");
}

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
      await assertRegionOpen(tx, input.regionId);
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
      const reopened = input.isActive === true && !before.isActive;
      const moved = input.regionId !== undefined && input.regionId !== before.regionId;
      if (reopened || moved) {
        await assertRegionOpen(tx, input.regionId === undefined ? before.regionId : input.regionId);
      }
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
  /** أرقام الشركة أو إقليم أو فرع واحد. المستوى نفسه لكل الصفحة */
  overview(actor: Actor, query: z.output<typeof overviewQuery>): Promise<Overview> {
    return this.#db.asActor(actor, async (tx) => {
      const { regionId, branchId } = query;
      const rows = await this.#selectBranches(tx, placed(actor, query));
      if (branchId && rows.length === 0) throw notFound("الفرع");
      const ids = rows.map((b) => b.id);
      const day = query.day ?? (await todayInBaghdad(tx));
      const days = await this.#days(tx, ids, day, WEEK_DAYS);
      const standings = await this.#standings(tx, ids);

      const week = [...new Set(days.map((d) => d.day))].sort().map((date) => {
        const { delivered, failed } = sumFields(onDay(days, date), DAY_FIELDS);
        return { day: date, delivered, failed };
      });
      const active = rows.filter((b) => b.isActive);
      const byRegion = Map.groupBy(
        active.filter((b) => b.regionId !== null),
        (b) => b.regionId ?? 0,
      );
      const worst = active
        .map((b) => ({ id: b.id, name: b.name, late: standings.get(b.id)?.late ?? 0 }))
        .reduce((a, b) => (b.late > a.late ? b : a), { id: 0, name: "", late: 0 });
      const headless = active.filter((b) => b.managerName === null);
      const level: Actor = branchId
        ? { ...actor, scope: "branch", branchId }
        : regionId
          ? { ...actor, scope: "region", regionId }
          : actor;

      return {
        day,
        flow: sumFields(onDay(days, day), DAY_FIELDS),
        previous: sumFields(onDay(days, dayBefore(day)), DAY_FIELDS),
        week,
        now: sumFields([...standings.values()], STANDING_FIELDS),
        regions: [...byRegion.entries()]
          .map(([id, members]) => {
            const memberIds = new Set(members.map((b) => b.id));
            const own = onDay(days, day).filter((d) => memberIds.has(d.branchId ?? 0));
            const { delivered, failed } = sumFields(own, DAY_FIELDS);
            const name = members[0]?.regionName ?? "";
            return { id, name, branchCount: members.length, delivered, failed };
          })
          .sort((a, b) => a.name.localeCompare(b.name, "ar")),
        mostLate: worst.late > 0 ? worst : null,
        withoutManager: {
          count: headless.length,
          first: headless[0] ? { id: headless[0].id, name: headless[0].name } : null,
        },
        people: can(actor.role, "users.read") ? await this.#people(tx, actor, level) : null,
      };
    });
  }

  /** الفروع مع أرقام يوم واحد. الفروع مئات لا آلاف، فترتيبها هنا أوضح من ترتيبها في القاعدة */
  branchBoard(actor: Actor, query: z.output<typeof branchBoardQuery>): Promise<BranchBoard> {
    return this.#db.asActor(actor, async (tx) => {
      const search = query.q
        ? or(
            ilike(branches.name, `%${escapeLike(query.q)}%`),
            ilike(branches.code, `${escapeLike(query.q)}%`),
          )
        : undefined;
      const rows = await this.#selectBranches(tx, and(placed(actor, query), search));
      const ids = rows.map((b) => b.id);
      const day = query.day ?? (await todayInBaghdad(tx));
      const days = onDay(await this.#days(tx, ids, day, 1), day);
      const standings = await this.#standings(tx, ids);

      const items = rows
        .map((b) => {
          const standing = standings.get(b.id);
          const flow = days.find((d) => d.branchId === b.id);
          return {
            id: b.id,
            code: b.code,
            name: b.name,
            regionName: b.regionName,
            managerName: b.managerName,
            staffCount: b.staffCount,
            isActive: b.isActive,
            late: standing?.late ?? 0,
            atWarehouse: standing?.atWarehouse ?? 0,
            outForDelivery: standing?.outForDelivery ?? 0,
            delivered: flow?.delivered ?? 0,
            failed: flow?.failed ?? 0,
            collected: flow?.collected ?? 0,
          };
        })
        .sort((a, b) => b.late - a.late || a.name.localeCompare(b.name, "ar"));
      type Item = (typeof items)[number];
      const belongs: Record<BranchFilter, (item: Item) => boolean> = {
        all: () => true,
        late: (item) => item.late > 0,
        headless: (item) => item.isActive && item.managerName === null,
        stopped: (item) => !item.isActive,
      };
      const count = (filter: BranchFilter) => items.filter(belongs[filter]).length;
      const shown = items.filter(belongs[query.show]);
      const start = (query.page - 1) * query.size;
      return {
        items: shown.slice(start, start + query.size),
        total: shown.length,
        counts: {
          all: count("all"),
          late: count("late"),
          headless: count("headless"),
          stopped: count("stopped"),
        },
      };
    });
  }

  /** صف لكل يوم حتى لو لم يحدث فيه شيء، فلا يختفي يوم من الرسم */
  #days(tx: Tx, ids: number[], lastDay: string, length: number) {
    return tx
      .select({
        day: sql<string>`g.day::date::text`,
        branchId: branchDays.branchId,
        ...(Object.fromEntries(
          DAY_FIELDS.map((key) => [
            key,
            sql<number>`coalesce(${branchDays[key]}, 0)`.mapWith(Number),
          ]),
        ) as Record<DayField, SQL<number>>),
      })
      .from(
        sql`generate_series(${lastDay}::date - ${length - 1}::int, ${lastDay}::date, '1 day') as g(day)`,
      )
      .leftJoin(
        branchDays,
        and(
          sql`${branchDays.day} = g.day::date`,
          ids.length ? inArray(branchDays.branchId, ids) : sql`false`,
        ),
      );
  }

  /** الشحنات المفتوحة الآن في كل فرع. ما بلا منطقة يُحسب على فرع المصدر لأنه من يصلحه */
  async #standings(tx: Tx, ids: number[]): Promise<Map<number, Standing>> {
    if (ids.length === 0) return new Map();
    const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
    const is = (status: Status) => count(sql`${shipments.status} = ${status}`);
    const rows = await tx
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
      .where(and(inArray(shipments.currentBranchId, ids), IS_OPEN))
      .groupBy(shipments.currentBranchId);
    const unplaced = await tx
      .select({ branchId: shipments.originBranchId, n: sql<number>`count(*)::int` })
      .from(shipments)
      .where(and(isNull(shipments.areaId), IS_OPEN, inArray(shipments.originBranchId, ids)))
      .groupBy(shipments.originBranchId);

    const result = new Map<number, Standing>(ids.map((id) => [id, { ...NOTHING_OPEN }]));
    for (const { branchId, ...row } of rows) result.set(branchId, { ...row, needsArea: 0 });
    for (const { branchId, n } of unplaced) {
      const standing = result.get(branchId);
      if (standing) standing.needsArea = n;
    }
    return result;
  }

  async #people(tx: Tx, actor: Actor, level: Actor): Promise<NonNullable<Overview["people"]>> {
    const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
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
      .where(and(usersInScope(actor), usersInScope(level), users.isActive));
    const [resets] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(auditLog)
      .where(
        and(
          sql`${auditLog.action} = 'user.mfa_reset'`,
          sql`${auditLog.at} > now() - interval '24 hours'`,
          auditInScope(actor),
          auditInScope(level),
        ),
      );
    if (!people) throw new Error("count returned no row");
    return { ...people, mfaResets: resets?.n ?? 0 };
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
type DayField = (typeof DAY_FIELDS)[number];

const NOTHING_OPEN: Standing = {
  fresh: 0,
  pickedUp: 0,
  atWarehouse: 0,
  inTransit: 0,
  outForDelivery: 0,
  late: 0,
  needsArea: 0,
};
const STANDING_FIELDS = Object.keys(NOTHING_OPEN) as (keyof Standing)[];

/** نطاق المستخدم، ثم ما اختاره داخله */
const placed = (
  actor: Actor,
  { regionId, branchId }: { regionId?: number | undefined; branchId?: number | undefined },
) =>
  and(
    branchesInScope(actor),
    regionId ? eq(branches.regionId, regionId) : undefined,
    branchId ? eq(branches.id, branchId) : undefined,
  );

const onDay = <T extends { day: string }>(rows: T[], day: string) =>
  rows.filter((row) => row.day === day);

const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

async function todayInBaghdad(tx: Tx): Promise<string> {
  const { rows } = await tx.execute<{ day: string }>(
    sql`select (now() at time zone 'Asia/Baghdad')::date::text as day`,
  );
  if (!rows[0]) throw new Error("no current date");
  return rows[0].day;
}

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
