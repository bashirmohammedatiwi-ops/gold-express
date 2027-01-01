/** قائمة عمل المخزن: تُقرأ من الرحلات والتوزيع والشحنات نفسها، فلا يكتبها أحد ولا تُنسى */
import type { StoreWorkItem } from "@dahab/shared";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { branches, shipments, tripShipments, trips, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { branchesInScope, branchNameOf } from "../../lib/scope.ts";
import { IS_ON_ITS_WAY_BACK } from "../handovers/handover-items.ts";
import { HEADED_TO, IN_CARRIER_LIST } from "../shipments/shipment-row.ts";

const COUNT = sql<number>`count(*)::int`;
const inStore = (branchId: number) =>
  and(eq(shipments.currentBranchId, branchId), eq(shipments.status, "at_warehouse"));

const EMPTY: Omit<StoreWorkItem, "kind"> = {
  subject: null,
  subjectId: null,
  toBranchId: null,
  waiting: 0,
  done: 0,
  at: null,
  isLate: false,
};

export class StoreWorkService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, branchId: number): Promise<StoreWorkItem[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), branchesInScope(actor)));
      if (!branch) throw notFound("الفرع");
      return [
        ...(await arrivals(tx, branchId)),
        ...(await intake(tx, branchId)),
        ...(await departures(tx, branchId)),
        ...(await outings(tx, branchId)),
        ...(await returns(tx, branchId)),
        ...(await stocktake(tx, branchId)),
      ];
    });
  }
}

/** رحلات في الطريق أو وصلت ولم تُطابق. الأقدم موعداً أولاً، فالمتأخرة في الأعلى */
async function arrivals(tx: Tx, branchId: number): Promise<StoreWorkItem[]> {
  const rows = await tx
    .select({
      id: trips.id,
      from: branchNameOf(trips.fromBranchId),
      expectedAt: trips.expectedAt,
      arrivedAt: trips.arrivedAt,
      loaded: COUNT,
      arrived: sql<number>`count(${tripShipments.arrivedAt})::int`,
    })
    .from(trips)
    .innerJoin(tripShipments, eq(tripShipments.tripId, trips.id))
    .where(and(eq(trips.toBranchId, branchId), inArray(trips.status, ["on_road", "arrived"])))
    .groupBy(trips.id)
    .orderBy(asc(trips.expectedAt));
  return rows.map(({ id, from, expectedAt, arrivedAt, loaded, arrived }) => ({
    ...EMPTY,
    kind: "arrive",
    subject: from,
    subjectId: String(id),
    waiting: loaded - arrived,
    done: arrived,
    at: expectedAt.toISOString(),
    isLate: arrivedAt === null && expectedAt < new Date(),
  }));
}

/** يظهر دائماً، فالتاجر قد يجلب شحناته إلى المخزن بنفسه بلا موعد */
async function intake(tx: Tx, branchId: number): Promise<StoreWorkItem[]> {
  const waiting = await tx.$count(
    shipments,
    and(eq(shipments.currentBranchId, branchId), eq(shipments.status, "picked_up")),
  );
  return [{ ...EMPTY, kind: "receive", waiting }];
}

/** الرحلات المفتوحة للتحميل، ثم كل وجهة تنتظر شحناتها رحلة لم تُفتح */
async function departures(tx: Tx, branchId: number): Promise<StoreWorkItem[]> {
  // تغطية الناقل تخص الوجهة والمحافظة. نثبّت المجموعات قبل الفحص كي لا تُستدعى الدالة لكل طرد.
  // الراجع يتجه إلى فرع المنشأ ولا يخضع لاستثناء الناقل ولو شارك الذهاب في الوجهة.
  const { rows: waiting } = await tx.execute<{
    toBranchId: number;
    name: string;
    count: number;
  }>(sql`
    with stored as materialized (
      select ${HEADED_TO} as target, direction, governorate, count(*) as parcels
      from ${shipments}
      where ${inStore(branchId)} and ${HEADED_TO} <> ${branchId} and not ${IN_CARRIER_LIST}
      group by 1, 2, 3
    )
    select target as "toBranchId",
      (select d.name from branch_directory d where d.id = stored.target) as name,
      sum(parcels)::int as count
    from stored
    where case when direction = 'forward' then not goes_by_carrier(target, governorate) else true end
    group by target
    order by sum(parcels) desc, target
  `);
  const open = await tx
    .select({
      id: trips.id,
      toBranchId: trips.toBranchId,
      name: branchNameOf(trips.toBranchId),
      expectedAt: trips.expectedAt,
      loaded: sql<number>`count(${tripShipments.shipmentId})::int`,
    })
    .from(trips)
    .leftJoin(tripShipments, eq(tripShipments.tripId, trips.id))
    .where(and(eq(trips.fromBranchId, branchId), eq(trips.status, "loading")))
    .groupBy(trips.id)
    .orderBy(asc(trips.expectedAt));
  const served = new Set(open.map(({ toBranchId }) => toBranchId));
  return [
    ...open.map(
      ({ id, toBranchId, name, expectedAt, loaded }): StoreWorkItem => ({
        ...EMPTY,
        kind: "load",
        subject: name,
        subjectId: String(id),
        toBranchId,
        waiting: waiting.find((row) => row.toBranchId === toBranchId)?.count ?? 0,
        done: loaded,
        at: expectedAt.toISOString(),
      }),
    ),
    ...waiting
      .filter(({ toBranchId }) => !served.has(toBranchId))
      .map(
        ({ toBranchId, name, count }): StoreWorkItem => ({
          ...EMPTY,
          kind: "load",
          subject: name,
          toBranchId,
          waiting: count,
        }),
      ),
  ];
}

/** ما وُزع على المندوبين ولم يخرج بعد */
async function outings(tx: Tx, branchId: number): Promise<StoreWorkItem[]> {
  const rows = await tx
    .select({ id: users.id, name: users.fullName, count: COUNT })
    .from(shipments)
    .innerJoin(users, eq(users.id, shipments.plannedCourierId))
    .where(
      and(inStore(branchId), isNotNull(shipments.plannedCourierId), sql`not ${IN_CARRIER_LIST}`),
    )
    .groupBy(users.id)
    .orderBy(asc(users.fullName));
  return rows.map(({ id, name, count }) => ({
    ...EMPTY,
    kind: "go_out",
    subject: name,
    subjectId: id,
    waiting: count,
  }));
}

/** راجع وصل فرع تاجره وينتظر تسليمه له */
async function returns(tx: Tx, branchId: number): Promise<StoreWorkItem[]> {
  const rows = await tx
    .select({ id: shipments.merchantId, name: shipments.merchantName, count: COUNT })
    .from(shipments)
    .where(
      and(
        inStore(branchId),
        eq(shipments.direction, "return"),
        eq(shipments.originBranchId, branchId),
        sql`not ${IS_ON_ITS_WAY_BACK}`,
      ),
    )
    .groupBy(shipments.merchantId, shipments.merchantName)
    .orderBy(sql`count(*) desc`);
  return rows.map(({ id, name, count }) => ({
    ...EMPTY,
    kind: "to_merchant",
    subject: name,
    subjectId: String(id),
    waiting: count,
  }));
}

async function stocktake(tx: Tx, branchId: number): Promise<StoreWorkItem[]> {
  const waiting = await tx.$count(shipments, inStore(branchId));
  return waiting > 0 ? [{ ...EMPTY, kind: "stocktake", waiting }] : [];
}
