/** الرحلات بين الفروع: من فتحها إلى مطابقتها في فرع الوصول */
import type { Trip, TripDetail, tripCreateBody, tripListQuery } from "@dahab/shared";
import { and, asc, desc, eq, inArray, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas, bags, branches, shipments, tripShipments, trips } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchesInScope, branchNameOf, inBranches, openBranchName } from "../../lib/scope.ts";
import { courierAt, type OperationsService } from "../shipments/operations.service.ts";
import { lockTrip } from "./trip-rules.ts";

/** يراها فرع الانطلاق وفرع الوصول */
const tripsInScope = (actor: Actor) =>
  actor.scope === "company"
    ? undefined
    : or(inBranches(actor, trips.fromBranchId), inBranches(actor, trips.toBranchId));

const counted = (condition: SQL) =>
  sql<number>`(select count(*)::int from ${tripShipments}
    where ${tripShipments.tripId} = ${trips.id} and ${condition})`;

const COLUMNS = {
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
  loaded: counted(sql`true`),
  arrived: counted(sql`${tripShipments.arrivedAt} is not null`),
  missing: counted(
    sql`${tripShipments.missedAt} is not null and ${tripShipments.arrivedAt} is null`,
  ),
};
type Row = {
  [K in keyof typeof COLUMNS]: K extends "expectedAt"
    ? Date
    : K extends "leftAt" | "arrivedAt" | "closedAt"
      ? Date | null
      : Trip[K & keyof Trip];
};
const toTrip = (row: Row): Trip => ({
  ...row,
  expectedAt: row.expectedAt.toISOString(),
  leftAt: row.leftAt?.toISOString() ?? null,
  arrivedAt: row.arrivedAt?.toISOString() ?? null,
  closedAt: row.closedAt?.toISOString() ?? null,
  isLate: row.arrivedAt === null && row.closedAt === null && row.expectedAt < new Date(),
});

const labelOf = (id: number) => `رحلة ${id}`;

export class TripsService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  list(actor: Actor, query: z.output<typeof tripListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const { branchId, heading } = query;
      const from = branchId && eq(trips.fromBranchId, branchId);
      const to = branchId && eq(trips.toBranchId, branchId);
      const place = heading === "in" ? to : heading === "out" ? from : from && to && or(from, to);
      const rows = await tx
        .select(COLUMNS)
        .from(trips)
        .where(
          and(
            tripsInScope(actor),
            place || undefined,
            query.status && eq(trips.status, query.status),
            query.cursor ? lt(trips.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(trips.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => row.id, size);
      return { ...page, items: page.items.map(toTrip) };
    });
  }

  get(actor: Actor, id: number): Promise<TripDetail> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx
        .select(COLUMNS)
        .from(trips)
        .where(and(eq(trips.id, id), tripsInScope(actor)));
      if (!row) throw notFound("الرحلة");
      const manifest = await tx
        .select({
          number: shipments.number,
          areaName: areas.name,
          codAmount: visibleAmount(actor),
          bagCode: bags.code,
          arrivedAt: tripShipments.arrivedAt,
          missedAt: tripShipments.missedAt,
        })
        .from(tripShipments)
        .innerJoin(shipments, eq(shipments.id, tripShipments.shipmentId))
        .leftJoin(areas, eq(areas.id, shipments.areaId))
        .leftJoin(bags, eq(bags.id, tripShipments.bagId))
        .where(eq(tripShipments.tripId, id))
        .orderBy(asc(bags.code), asc(tripShipments.loadedAt), asc(shipments.id));
      return {
        ...toTrip(row),
        shipments: manifest.map(({ arrivedAt, missedAt, ...shipment }) => ({
          ...shipment,
          arrivedAt: arrivedAt?.toISOString() ?? null,
          isMissing: missedAt !== null && arrivedAt === null,
        })),
      };
    });
  }

  open(actor: Actor, input: z.output<typeof tripCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const { fromBranchId, toBranchId } = input;
      const [from] = await tx
        .select({ name: branches.name })
        .from(branches)
        .where(and(eq(branches.id, fromBranchId), branches.isActive, branchesInScope(actor)));
      if (!from || (await openBranchName(tx, fromBranchId)) === null) {
        throw invalidField("fromBranchId", "اختر فرعاً تعمل فيه");
      }
      if (fromBranchId === toBranchId) throw invalidField("toBranchId", "اختر فرعاً آخر");
      const to = await openBranchName(tx, toBranchId);
      if (to === null) throw invalidField("toBranchId", "الفرع غير موجود أو مغلق");
      const expectedAt = new Date(input.expectedAt);
      if (expectedAt <= new Date()) throw invalidField("expectedAt", "اختر موعداً قادماً");
      const driver = await courierAt(tx, input.driverId, fromBranchId);
      const { id } = onlyRow(
        await tx
          .insert(trips)
          .values({ ...input, expectedAt, driverName: driver.fullName, openedBy: actor.id })
          .returning({ id: trips.id }),
      );
      await writeAudit(tx, meta, {
        actor,
        action: "trip.opened",
        entity: { id, label: labelOf(id) },
        branchId: fromBranchId,
        after: { origin: from.name, destination: to, driver: driver.fullName },
      });
      return { id };
    });
  }

  /** بعد الانطلاق لا يُحمَّل فيها ولا يُنزل منها */
  leave(actor: Actor, id: number): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const trip = await this.#lockFrom(tx, actor, id);
      const [first] = await tx
        .select({ id: tripShipments.shipmentId })
        .from(tripShipments)
        .where(eq(tripShipments.tripId, id))
        .limit(1);
      if (!first) throw new AppError(409, "trip_empty", "لا توجد شحنات في الرحلة");
      if (trip.status !== "loading") throw new AppError(409, "trip_left", "انطلقت الرحلة سابقاً");
      await tx.update(trips).set({ status: "on_road", leftAt: new Date() }).where(eq(trips.id, id));
    });
  }

  cancel(actor: Actor, id: number, note: string | null, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const trip = await this.#lockFrom(tx, actor, id);
      if (trip.status !== "loading") throw new AppError(409, "trip_left", "انطلقت الرحلة");
      if (!note) throw invalidField("note", "اكتب السبب");
      const [loaded] = await tx
        .select({ id: tripShipments.shipmentId })
        .from(tripShipments)
        .where(eq(tripShipments.tripId, id))
        .limit(1);
      if (loaded) throw new AppError(409, "trip_loaded", "أنزل شحناتها أولاً، ثم ألغها");
      await tx
        .update(trips)
        .set({ status: "cancelled", closedAt: new Date(), note })
        .where(eq(trips.id, id));
      await writeAudit(tx, meta, {
        actor,
        action: "trip.cancelled",
        entity: { id, label: labelOf(id) },
        branchId: trip.fromBranchId,
        after: { reason: note },
      });
    });
  }

  /** مطابقة الوصول: ما لم يُمسح يبقى على ذمة السائق، وتُفتح له قضية فقدان */
  close(actor: Actor, id: number, note: string | null, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      // الشحنات قبل الرحلة، كما تفعل مسحة الوصول، فلا ينتظر أحدهما الآخر
      await lockAboard(tx, id);
      const trip = await lockTrip(tx, id);
      const [here] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, trip.toBranchId), branchesInScope(actor)));
      if (!here) throw notFound("الرحلة");
      if (trip.status === "closed" || trip.status === "cancelled") {
        throw new AppError(409, "trip_closed", "أُغلقت الرحلة سابقاً");
      }
      if (trip.leftAt === null) throw new AppError(409, "trip_not_left", "لم تنطلق الرحلة بعد");
      // قُرئت من جديد بعد القفل: ما وصل قبله لم يعد فيها
      const missing = await lockAboard(tx, id);
      const now = new Date();
      if (missing.length > 0) {
        if (!note) throw invalidField("note", "اكتب ما تعرفه عن الناقص");
        for (const row of missing) {
          await this.#operations.apply(tx, actor, row, { operation: "report_missing", note });
        }
        const ids = missing.map((row) => row.id);
        await tx
          .update(tripShipments)
          .set({ missedAt: now })
          .where(and(eq(tripShipments.tripId, id), inArray(tripShipments.shipmentId, ids)));
      }
      await tx
        .update(trips)
        .set({ status: "closed", arrivedAt: trip.arrivedAt ?? now, closedAt: now, note })
        .where(eq(trips.id, id));
      await writeAudit(tx, meta, {
        actor,
        action: "trip.closed",
        entity: { id, label: labelOf(id) },
        branchId: trip.toBranchId,
        after: { missing: missing.length, note },
      });
      return { missing: missing.length };
    });
  }

  async #lockFrom(tx: Tx, actor: Actor, id: number) {
    const trip = await lockTrip(tx, id);
    const [here] = await tx
      .select({ id: branches.id })
      .from(branches)
      .where(and(eq(branches.id, trip.fromBranchId), branchesInScope(actor)));
    if (!here) throw notFound("الرحلة");
    return trip;
  }
}

/** ما زال فيها: تخرج منها الشحنة لحظة وصولها */
const lockAboard = (tx: Tx, tripId: number) =>
  tx
    .select()
    .from(shipments)
    .where(eq(shipments.tripId, tripId))
    .orderBy(asc(shipments.id))
    .for("update");

/** المنفيست يتبع الشحنة: يُكتب مع كل تحميل ووصول وإنزال */
export async function followTrips(tx: Tx, { type, at, before, after }: ShipmentHappening) {
  if (type === "load_transfer" && after.tripId !== null) {
    await tx.insert(tripShipments).values({
      tripId: after.tripId,
      shipmentId: after.id,
      bagId: after.bagId,
      loadedAt: at,
    });
    return;
  }
  const tripId = before?.tripId ?? null;
  if (tripId === null) return;
  const line = and(eq(tripShipments.tripId, tripId), eq(tripShipments.shipmentId, after.id));
  if (type === "unload") await tx.delete(tripShipments).where(line);
  if (type !== "arrive") return;
  await tx.update(tripShipments).set({ arrivedAt: at }).where(line);
  // أول شحنة تصل تعني أن الرحلة وصلت، ولو نسي فرع الانطلاق أن يسجل انطلاقها
  await tx
    .update(trips)
    .set({
      status: "arrived",
      arrivedAt: at,
      leftAt: sql`coalesce(${trips.leftAt}, ${at.toISOString()}::timestamptz)`,
    })
    .where(and(eq(trips.id, tripId), inArray(trips.status, ["loading", "on_road"])));
}
