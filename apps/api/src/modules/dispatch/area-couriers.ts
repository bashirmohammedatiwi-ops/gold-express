/** من يأخذ كل منطقة، وبأي ترتيب يُقترح */
import {
  type AreaCouriers,
  type AreaCouriersList,
  type AreaGap,
  type areaCouriersBody,
  type areaCouriersQuery,
  isoDayOf,
  zoneOf,
} from "@dahab/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated } from "../../db/client.ts";
import { areas, courierAreas, shipments, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { holdersOf } from "../../lib/roles.ts";
import { inBranches } from "../../lib/scope.ts";
import { assertBranch } from "./dispatch.service.ts";
import { lockPlan, readyIn } from "./plan-rules.ts";

const HAS_GAP: Record<AreaGap, (area: AreaCouriers) => boolean> = {
  no_courier: ({ couriers }) => couriers.length === 0,
  no_priority: ({ couriers }) =>
    couriers.length > 0 && couriers.every(({ priority }) => priority === null),
};

/** الأكثر انتظاراً أولاً، فما ينقصه مندوب وفيه شحنات يُرى قبل غيره */
export const areaCouriers = (
  db: Db,
  actor: Actor,
  { branchId, gap, zone }: z.output<typeof areaCouriersQuery>,
): Promise<AreaCouriersList> =>
  db.asActor(actor, async (tx) => {
    await assertBranch(tx, actor, branchId);
    const waiting = new Map(
      (
        await tx
          .select({ areaId: shipments.areaId, count: sql<number>`count(*)::int` })
          .from(shipments)
          .where(readyIn(branchId, isoDayOf(new Date())))
          .groupBy(shipments.areaId)
      ).map(({ areaId, count }) => [areaId, count]),
    );
    const known = await tx
      .select({
        areaId: courierAreas.areaId,
        courierId: courierAreas.courierId,
        courierName: users.fullName,
        priority: courierAreas.priority,
      })
      .from(courierAreas)
      .innerJoin(users, eq(users.id, courierAreas.courierId))
      .where(and(eq(users.branchId, branchId), users.isActive, holdersOf("shipments.carry")))
      .orderBy(sql`${courierAreas.priority} nulls last`, asc(users.fullName));
    const byArea = Map.groupBy(known, ({ areaId }) => areaId);
    const all = (
      await tx
        .select({ areaId: areas.id, areaName: areas.name, isCenter: areas.isCenter })
        .from(areas)
        .where(eq(areas.branchId, branchId))
        .orderBy(asc(areas.name))
    ).map((area) => ({
      ...area,
      waiting: waiting.get(area.areaId) ?? 0,
      couriers: (byArea.get(area.areaId) ?? []).map(({ areaId: _, ...courier }) => courier),
    }));
    const countOf = (one: AreaGap) => all.filter(HAS_GAP[one]).length;
    return {
      items: all
        .filter((area) => !gap || HAS_GAP[gap](area))
        .filter(({ isCenter }) => !zone || zoneOf(isCenter) === zone)
        .sort((a, b) => b.waiting - a.waiting),
      gaps: { no_courier: countOf("no_courier"), no_priority: countOf("no_priority") },
    };
  });

export const setAreaCouriers = (
  db: Db,
  actor: Actor,
  areaId: number,
  { ranked, others }: z.output<typeof areaCouriersBody>,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const [area] = await tx
      .select({ name: areas.name, branchId: areas.branchId })
      .from(areas)
      .where(and(eq(areas.id, areaId), inBranches(actor, areas.branchId)));
    if (!area) throw notFound("المنطقة");
    // مشرفان معاً: الثاني ينتظر، ويبقى ما كتبه الأخير كاملاً لا خليطاً منهما
    await lockPlan(tx, area.branchId);
    const ids = [...ranked, ...others];
    const people = await tx
      .select({ id: users.id, name: users.fullName })
      .from(users)
      .where(
        and(
          inArray(users.id, ids),
          eq(users.branchId, area.branchId),
          users.isActive,
          holdersOf("shipments.carry"),
        ),
      );
    if (people.length !== ids.length) {
      throw invalidField("ranked", "اختر مندوبين يعملون في فرع هذه المنطقة");
    }
    const inOrder = and(eq(courierAreas.areaId, areaId), eq(users.id, courierAreas.courierId));
    const before = await tx
      .select({ name: users.fullName, priority: courierAreas.priority })
      .from(courierAreas)
      .innerJoin(users, inOrder)
      .orderBy(sql`${courierAreas.priority} nulls last`, asc(users.fullName));
    // وفيهم من نُقل إلى فرع آخر ولا يراه هذا المشرف
    await elevated(tx, () => tx.delete(courierAreas).where(eq(courierAreas.areaId, areaId)));
    if (ids.length > 0) {
      await tx
        .insert(courierAreas)
        .values([
          ...ranked.map((courierId, i) => ({ courierId, areaId, priority: i + 1 })),
          ...others.map((courierId) => ({ courierId, areaId })),
        ]);
    }
    const names = new Map(people.map(({ id, name }) => [id, name]));
    const listed = (list: readonly string[]) => list.map((id) => names.get(id)).join("، ");
    const named = (isRanked: boolean) =>
      before
        .filter(({ priority }) => (priority !== null) === isRanked)
        .map(({ name }) => name)
        .join("، ");
    await writeAudit(tx, meta, {
      actor,
      action: "area.couriers",
      entity: { id: areaId, label: area.name },
      branchId: area.branchId,
      before: { ranked: named(true), others: named(false) },
      after: { ranked: listed(ranked), others: listed(others) },
    });
  });
