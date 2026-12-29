/** لوحة الإدارة: أرقام الشركة والفروع ومندوبي كل فرع */
import {
  type Branch,
  type BranchBoard,
  type BranchCourier,
  type BranchFilter,
  type branchBoardQuery,
  can,
  type Overview,
  onlyEnters,
  type overviewQuery,
  usesOldSystem,
  WEEK_DAYS,
} from "@dahab/shared";
import { and, asc, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { auditLog, branches, shipments, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { countsCash, hidesTodayTotal } from "../../lib/hidden-cash.ts";
import { holdersOf, mustUseMfa } from "../../lib/roles.ts";
import {
  auditInScope,
  branchesInScope,
  escapeLike,
  IS_DELIVERED,
  usersInScope,
} from "../../lib/scope.ts";
import { TODAY } from "../../lib/today.ts";
import { selectBranches } from "../organization/branches.service.ts";
import {
  DAY_FIELDS,
  dayBefore,
  daysOf,
  onDay,
  STANDING_FIELDS,
  standingsOf,
  sumFields,
  todayInBaghdad,
} from "./figures.ts";
import { DAYS_TO_CLOSE, dayToClose, unclosedOf } from "./unclosed.ts";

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

/** كم فرعاً، وأولها حتى يُفتح وحده */
const countOf = ([first, ...rest]: Branch[]) => ({
  count: first ? rest.length + 1 : 0,
  first: first ? { id: first.id, name: first.name } : null,
});

/** أداء كل إقليم في يوم واحد */
function regionRates(active: Branch[], days: Awaited<ReturnType<typeof daysOf>>) {
  const rates = new Map<number, Overview["regions"][number]>();
  for (const { id, regionId, regionName } of active) {
    if (regionId === null || regionName === null) continue;
    const rate = rates.get(regionId) ?? {
      id: regionId,
      name: regionName,
      branchCount: 0,
      outForDelivery: 0,
      deliveredOfOut: 0,
      delivered: 0,
      failed: 0,
    };
    const flow = sumFields(
      days.filter((day) => day.branchId === id),
      DAY_FIELDS,
    );
    rate.branchCount += 1;
    for (const field of ["outForDelivery", "deliveredOfOut", "delivered", "failed"] as const) {
      rate[field] += flow[field];
    }
    rates.set(regionId, rate);
  }
  return [...rates.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

/** ما يتسع له سطر القرار من أسماء الفروع */
const NAMED = 3;
const namedOf = (list: Branch[]) => ({
  count: list.length,
  first: list.slice(0, NAMED).map(({ id, name }) => ({ id, name })),
});

/** مجموع النقد لا يخص من يكتب الشحنات وحدها، ومجموع اليوم لا يراه من سيعدّه */
const hidesCollected = async (tx: Tx, actor: Actor, day: string): Promise<boolean> =>
  onlyEnters(actor) || (day === (await todayInBaghdad(tx)) && (await hidesTodayTotal(tx, actor)));

export class DashboardService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** أرقام الشركة أو إقليم أو فرع واحد. المستوى نفسه لكل الصفحة */
  overview(actor: Actor, query: z.output<typeof overviewQuery>): Promise<Overview> {
    return this.#db.asActor(actor, async (tx) => {
      const { regionId, branchId } = query;
      const rows = await selectBranches(tx, placed(actor, query));
      if (branchId && rows.length === 0) throw notFound("الفرع");
      const ids = rows.map((b) => b.id);
      const day = query.day ?? (await todayInBaghdad(tx));
      const days = await daysOf(tx, ids, day, WEEK_DAYS);
      const standings = await standingsOf(tx, ids);

      const week = [...new Set(days.map((d) => d.day))].sort().map((date) => {
        const { delivered, failed } = sumFields(onDay(days, date), DAY_FIELDS);
        return { day: date, delivered, failed };
      });
      const active = rows.filter((b) => b.isActive);
      const worst = active
        .map((b) => ({ id: b.id, name: b.name, late: standings.get(b.id)?.late ?? 0 }))
        .reduce((a, b) => (b.late > a.late ? b : a), { id: 0, name: "", late: 0 });
      const headless = active.filter((b) => b.managerName === null);
      const closingDay = dayToClose(day);
      const unclosed = await unclosedOf(tx, actor, days, closingDay);
      const open = active.filter(({ id }) => unclosed?.get(id));
      const level: Actor = branchId
        ? { ...actor, scope: "branch", branchId }
        : regionId
          ? { ...actor, scope: "region", regionId }
          : actor;

      const flow = sumFields(onDay(days, day), DAY_FIELDS);
      const hidden = await hidesCollected(tx, actor, day);

      return {
        day,
        flow: { ...flow, collected: hidden ? null : flow.collected },
        previous: {
          ...sumFields(onDay(days, dayBefore(day)), DAY_FIELDS),
          ...(onlyEnters(actor) && { collected: null }),
        },
        week,
        now: sumFields([...standings.values()], STANDING_FIELDS),
        regions: regionRates(active, onDay(days, day)),
        mostLate: worst.late > 0 ? worst : null,
        withoutManager: countOf(headless),
        unclosed: unclosed && { day: closingDay, ...namedOf(open) },
        twoSystems: namedOf(active.filter(({ stage }) => usesOldSystem(stage))),
        team: can(actor, "users.read") ? await this.#team(tx, actor, level) : null,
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
      const rows = await selectBranches(tx, and(placed(actor, query), search));
      const ids = rows.map((b) => b.id);
      const day = query.day ?? (await todayInBaghdad(tx));
      const all = await daysOf(tx, ids, day, DAYS_TO_CLOSE);
      const days = onDay(all, day);
      const closingDay = dayToClose(day);
      const unclosed = await unclosedOf(tx, actor, all, closingDay);
      const standings = await standingsOf(tx, ids);

      const hidden = await hidesCollected(tx, actor, day);
      const items = rows
        .map((b) => {
          const standing = standings.get(b.id);
          const flow = days.find((d) => d.branchId === b.id);
          const isUnclosed = unclosed?.get(b.id);
          return {
            id: b.id,
            code: b.code,
            name: b.name,
            regionName: b.regionName,
            managerName: b.managerName,
            staffCount: b.staffCount,
            isActive: b.isActive,
            stage: b.stage,
            pausedReason: b.pausedReason,
            late: standing?.late ?? 0,
            atWarehouse: standing?.atWarehouse ?? 0,
            outNow: standing?.outForDelivery ?? 0,
            outForDelivery: flow?.outForDelivery ?? 0,
            deliveredOfOut: flow?.deliveredOfOut ?? 0,
            delivered: flow?.delivered ?? 0,
            failed: flow?.failed ?? 0,
            collected: hidden ? null : (flow?.collected ?? 0),
            isYesterdayClosed: isUnclosed === undefined ? null : !isUnclosed,
          };
        })
        // نقد أمس الذي لم يُجرد يسبق الشحنات المتأخرة
        .sort(
          (a, b) =>
            Number(b.isYesterdayClosed === false) - Number(a.isYesterdayClosed === false) ||
            b.late - a.late ||
            a.name.localeCompare(b.name, "ar"),
        );
      type Item = (typeof items)[number];
      const belongs: Record<BranchFilter, (item: Item) => boolean> = {
        all: () => true,
        unclosed: (item) => item.isActive && item.isYesterdayClosed === false,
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
          unclosed: count("unclosed"),
          late: count("late"),
          headless: count("headless"),
          stopped: count("stopped"),
        },
        closingDay,
      };
    });
  }

  /** عمل مندوبي الفرع اليوم */
  couriers(actor: Actor, branchId: number): Promise<BranchCourier[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), branchesInScope(actor)));
      if (!branch) throw notFound("الفرع");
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
            IS_DELIVERED,
            sql`${shipments.statusChangedAt} >= ${TODAY}`,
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
          collectedToday:
            countsCash(actor) || onlyEnters(actor)
              ? sql<null>`null`
              : sql<number>`coalesce(${today.collected}, 0)`.mapWith(Number),
        })
        .from(users)
        .leftJoin(today, eq(today.courierId, users.id))
        .leftJoin(holding, eq(holding.holderId, users.id))
        .where(and(eq(users.branchId, branchId), holdersOf("shipments.carry"), users.isActive))
        .orderBy(desc(holding.held), asc(users.fullName));
    });
  }

  async #team(tx: Tx, actor: Actor, level: Actor): Promise<NonNullable<Overview["team"]>> {
    const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
    const team = onlyRow(
      await tx
        .select({
          active: sql<number>`count(*)::int`,
          couriers: count(holdersOf("shipments.carry")),
          withoutMfa: count(sql`${users.mfaEnabledAt} is null and ${mustUseMfa}`),
          neverSignedIn: count(sql`${users.lastLoginAt} is null`),
        })
        .from(users)
        .where(and(usersInScope(actor), usersInScope(level), users.isActive)),
    );
    const resets = onlyRow(
      await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(auditLog)
        .where(
          and(
            sql`${auditLog.action} = 'user.mfa_reset'`,
            sql`${auditLog.at} > now() - interval '24 hours'`,
            auditInScope(actor),
            auditInScope(level),
          ),
        ),
    );
    return { ...team, mfaResets: resets.n };
  }
}
