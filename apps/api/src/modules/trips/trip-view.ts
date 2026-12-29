/** الرحلة كما تُعرض في القائمة وفي صفحتها، ولمن */
import type { Trip, tripListQuery } from "@dahab/shared";
import { and, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { tripShipments, trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";

/** يراها فرع الانطلاق وفرع الوصول */
export const tripsInScope = (actor: Actor) =>
  actor.scope === "company"
    ? undefined
    : or(inBranches(actor, trips.fromBranchId), inBranches(actor, trips.toBranchId));

const counted = (condition: SQL) =>
  sql<number>`(select count(*)::int from ${tripShipments}
    where ${tripShipments.tripId} = ${trips.id} and ${condition})`;

export const TRIP_COLUMNS = {
  id: trips.id,
  fromBranchId: trips.fromBranchId,
  fromBranchName: branchNameOf(trips.fromBranchId),
  toBranchId: trips.toBranchId,
  toBranchName: branchNameOf(trips.toBranchId),
  driverId: trips.driverId,
  driverName: trips.driverName,
  vehicle: trips.vehicle,
  isRelay: trips.isRelay,
  status: trips.status,
  expectedAt: trips.expectedAt,
  leftAt: trips.leftAt,
  arrivedAt: trips.arrivedAt,
  closedAt: trips.closedAt,
  note: trips.note,
  carriedBy: trips.carriedBy,
  haulerName: trips.haulerName,
  cost: {
    amount: trips.cost,
    byRoute: trips.routeCost,
    center: sql<number>`coalesce(${trips.centerCount}, 0)`,
    outskirts: sql<number>`coalesce(${trips.outskirtsCount}, 0)`,
    note: trips.costNote,
    byName: trips.costByName,
  },
  loaded: counted(sql`true`),
  arrived: counted(sql`${tripShipments.arrivedAt} is not null`),
  missing: counted(
    sql`${tripShipments.missedAt} is not null and ${tripShipments.arrivedAt} is null`,
  ),
};
type Row = {
  [K in keyof typeof TRIP_COLUMNS]: K extends "expectedAt"
    ? Date
    : K extends "leftAt" | "arrivedAt" | "closedAt"
      ? Date | null
      : Trip[K & keyof Trip];
};
export const toTrip = (row: Row, seesCost: boolean): Trip => ({
  ...row,
  cost: seesCost ? row.cost : null,
  expectedAt: row.expectedAt.toISOString(),
  leftAt: row.leftAt?.toISOString() ?? null,
  arrivedAt: row.arrivedAt?.toISOString() ?? null,
  closedAt: row.closedAt?.toISOString() ?? null,
  isLate: row.arrivedAt === null && row.closedAt === null && row.expectedAt < new Date(),
});

/** ما انطلق ولا كلفة له لأن فرعيه بلا مسار، وما غيّر أحد كلفته */
export const COST_IS: Record<
  NonNullable<z.output<typeof tripListQuery>["cost"]>,
  SQL | undefined
> = {
  none: and(isNotNull(trips.leftAt), isNull(trips.cost)),
  changed: isNotNull(trips.costNote),
};
