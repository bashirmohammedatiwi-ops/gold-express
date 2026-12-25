/** تنبيهات الفرع: تُقرأ من حال الشحنات والرحلات الآن، فلا تنبيه قديم ولا تنبيه يُنسى */
import { type BranchAlert, type BranchAlertKind, daysKept } from "@dahab/shared";
import { and, asc, eq, gte, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import { branches, cases, shipments, trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { couriersOfBranch, heldBy, heldOf } from "../courier-days/held.ts";

/** ما يُعرض تحت كل تنبيه. البقية في قائمتها */
const SHOWN = 5;
/** يومان متتاليان بلا وصول يعنيان خللاً في التوزيع، لا تأخراً عابراً */
const NOT_REACHED_DAYS = 2;

type Entry = BranchAlert["first"][number];
interface Finding {
  count: number;
  first: Entry[];
}

const listed = (entries: Entry[]): Finding => ({
  count: entries.length,
  first: entries.slice(0, SHOWN),
});
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);

/** صف زائد عن المعروض يحمل العدد الكلي، فلا يُقرأ الجدول مرتين */
const TOTAL = sql<number>`(count(*) over ())::int`;
const counted = (rows: (Entry & { total: number })[]): Finding => ({
  count: rows[0]?.total ?? 0,
  first: rows.map(({ id, label }) => ({ id, label })),
});

async function shipmentsWhere(tx: Tx, where: SQL | undefined, since: PgColumn): Promise<Finding> {
  return counted(
    await tx
      .select({ id: shipments.number, label: shipments.number, total: TOTAL })
      .from(shipments)
      .where(where)
      .orderBy(asc(since))
      .limit(SHOWN),
  );
}

async function tripsWhere(tx: Tx, where: SQL | undefined): Promise<Finding> {
  return counted(
    await tx
      .select({
        id: sql<string>`${trips.id}::text`,
        label: sql<string>`'رحلة ' || ${trips.id} || ' مع ' || ${trips.driverName}`,
        total: TOTAL,
      })
      .from(trips)
      .where(and(where, isNull(trips.closedAt)))
      .orderBy(asc(trips.expectedAt))
      .limit(SHOWN),
  );
}

async function missingIn(tx: Tx, branchId: number): Promise<Finding> {
  return counted(
    await tx
      .select({
        id: shipments.number,
        label: sql<string>`${shipments.number} || '، بعهدة ' || ${cases.heldByName}`,
        total: TOTAL,
      })
      .from(cases)
      .innerJoin(shipments, eq(shipments.id, cases.shipmentId))
      .where(and(eq(cases.branchId, branchId), isNull(cases.closedAt)))
      .orderBy(asc(cases.openedAt))
      .limit(SHOWN),
  );
}

export class BranchAlertsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, branchId: number): Promise<BranchAlert[]> {
    return this.#db.asActor(actor, async (tx) => {
      const [branch] = await tx
        .select({ id: branches.id })
        .from(branches)
        .where(and(eq(branches.id, branchId), branchesInScope(actor)));
      if (!branch) throw notFound("الفرع");
      const place = await workplaceOf(tx, branchId);
      const { rules, today } = place;

      const couriers = await couriersOfBranch(tx, branchId);
      const day = (row: (typeof couriers)[number]) => ({ id: row.id, label: row.fullName });
      const open = couriers.filter((row) => row.day && row.day.closedAt === null);
      const keptLong = (await heldBy(tx, eq(shipments.currentBranchId, branchId))).filter(
        ({ row, isMissing }) => !isMissing && daysKept(heldOf(row), place) >= rules.keepWarnDay,
      );
      const stored = and(
        eq(shipments.currentBranchId, branchId),
        eq(shipments.status, "at_warehouse"),
      );

      const found: Record<BranchAlertKind, Finding> = {
        day_not_closed: listed(open.filter((row) => (row.day?.day ?? today) < today).map(day)),
        late_trips: await tripsWhere(
          tx,
          and(
            eq(trips.toBranchId, branchId),
            isNull(trips.arrivedAt),
            lt(trips.expectedAt, hoursAgo(rules.lateTripHours)),
          ),
        ),
        unmatched_trips: await tripsWhere(
          tx,
          and(eq(trips.toBranchId, branchId), lt(trips.arrivedAt, hoursAgo(rules.openTripHours))),
        ),
        off_hours: await shipmentsWhere(
          tx,
          and(eq(shipments.currentBranchId, branchId), isNotNull(shipments.offHoursAt)),
          shipments.offHoursAt,
        ),
        missing: await missingIn(tx, branchId),
        not_accepted: listed(
          open
            .filter(({ day }) => day?.day === today && !day.acceptedAt)
            .filter(({ day }) => day && day.startedAt < hoursAgo(rules.acceptHours))
            .map(day),
        ),
        kept_long: listed(
          keptLong.map(({ row }) => ({
            id: row.number,
            label: `${row.number} مع ${row.holderName}`,
          })),
        ),
        not_reached: await shipmentsWhere(
          tx,
          and(
            eq(shipments.currentBranchId, branchId),
            eq(shipments.status, "out_for_delivery"),
            gte(shipments.notReachedDays, NOT_REACHED_DAYS),
          ),
          shipments.notReachedAt,
        ),
        idle: await shipmentsWhere(
          tx,
          and(stored, lt(shipments.statusChangedAt, hoursAgo(rules.idleHours))),
          shipments.statusChangedAt,
        ),
        no_area: await shipmentsWhere(
          tx,
          and(stored, isNull(shipments.areaId)),
          shipments.statusChangedAt,
        ),
      };
      return (Object.keys(found) as BranchAlertKind[]).flatMap((kind) =>
        found[kind].count > 0 ? [{ kind, ...found[kind] }] : [],
      );
    });
  }
}
