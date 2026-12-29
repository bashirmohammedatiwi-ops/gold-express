/**
 * كلفة الرحلة: يحسبها المسار لحظة الانطلاق وتبقى كما حُسبت، ويغيّرها مخوّل بسبب.
 * رقم للتقارير وحدها: لا يدخل الدفتر، ولا يصير ديناً على فرع. ما يُدفع يُكتب مصروفاً.
 */
import { routeCostOf, type tripCostBody } from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  areas,
  branches,
  branchRoutes,
  shipments,
  tripShipments,
  trips,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { lockTrip, type TripRow } from "./trip-rules.ts";

const routeOf = async (tx: Tx, from: number, to: number) => {
  const [route] = await tx
    .select()
    .from(branchRoutes)
    .where(
      and(
        eq(branchRoutes.fromBranchId, from),
        eq(branchRoutes.toBranchId, to),
        branchRoutes.isActive,
      ),
    );
  return route ?? null;
};

/** من يحمل على هذا الطريق. بلا مسار يحملها مندوبنا */
export async function carrierOn(tx: Tx, from: number, to: number) {
  const route = await routeOf(tx, from, to);
  return { carriedBy: route?.carriedBy ?? ("courier" as const), haulerName: route?.haulerName };
}

/** تُنادى مرة لكل رحلة، ولا يُحمَّل فيها بعدها. بلا مسار يُعدّ ما فيها وتبقى بلا كلفة */
export async function costNow(tx: Tx, trip: TripRow) {
  const isOutskirts = sql`${shipments.direction} = 'forward' and ${areas.isCenter} is false`;
  const carried = onlyRow(
    await tx
      .select({
        center: sql<number>`(count(*) filter (where (${isOutskirts}) is not true))::int`,
        outskirts: sql<number>`(count(*) filter (where ${isOutskirts}))::int`,
      })
      .from(tripShipments)
      .innerJoin(shipments, eq(shipments.id, tripShipments.shipmentId))
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(eq(tripShipments.tripId, trip.id)),
  );
  const route = await routeOf(tx, trip.fromBranchId, trip.toBranchId);
  const cost = route && routeCostOf(route, carried);
  return {
    centerCount: carried.center,
    outskirtsCount: carried.outskirts,
    routeCost: cost,
    cost,
  };
}

export const changeTripCost = (
  db: Db,
  actor: Actor,
  id: number,
  { cost, note }: z.output<typeof tripCostBody>,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    // المحاسب يغيّر الكلفة ولا يغيّر الرحلة، والقاعدة تعرف الثانية وحدها
    const trip = await elevated(tx, () => lockTrip(tx, id));
    const [from] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, trip.fromBranchId), branchesInScope(actor)));
    if (!from) throw notFound("الرحلة");
    if (trip.leftAt === null) {
      throw new AppError(409, "trip_not_left", "تُحسب كلفة الرحلة عند انطلاقها، ثم تُغيَّر");
    }
    if (trip.cost === cost) {
      throw new AppError(409, "same_cost", "هذه كلفتها الآن. اكتب الكلفة الجديدة");
    }
    await elevated(tx, () =>
      tx
        .update(trips)
        .set({ cost, costNote: note, costByName: actor.fullName })
        .where(eq(trips.id, id)),
    );
    await writeAudit(tx, meta, {
      actor,
      action: "trip.cost",
      entity: { id, label: `رحلة ${id}` },
      branchId: trip.fromBranchId,
      before: { cost: trip.cost },
      after: { cost, reason: note },
    });
  });
