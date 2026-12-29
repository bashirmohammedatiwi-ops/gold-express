/** تنبيهات الفرع: تُقرأ من حال الشحنات والرحلات الآن، فلا تنبيه قديم ولا تنبيه يُنسى */
import {
  BRANCH_ALERT_KINDS,
  type BranchAlert,
  type BranchAlertKind,
  daysKept,
} from "@dahab/shared";
import { and, asc, eq, gte, isNotNull, isNull, lt, ne, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db, Tx } from "../../db/client.ts";
import {
  amountRequests,
  branches,
  cases,
  shipmentChanges,
  shipments,
  trips,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { couriersOfBranch, heldBy, heldOf } from "../courier-days/held.ts";
import { lateCarrierNews } from "./carrier-alerts.ts";
import { type CashAlertKind, cashAlerts } from "./cash-alerts.ts";
import { counted, type Finding, hoursAgo, listed, SHOWN, TOTAL } from "./finding.ts";
import {
  lateCounts,
  latePickups,
  leftPartners,
  stoppedLinks,
  valueChecks,
} from "./merchant-alerts.ts";
import { latePhotos, substituteCodes } from "./proof-alerts.ts";
import { newDevices, waitingReports } from "./report-alerts.ts";

/** يومان متتاليان بلا وصول يعنيان خللاً في التوزيع، لا تأخراً عابراً */
const NOT_REACHED_DAYS = 2;

/** كشرط isPromised في الطلبات: تختفي عندما تبدأ زيارتها التالية */
const IS_PROMISED = sql`exists (select 1 from ${amountRequests}
  where ${amountRequests.shipmentId} = ${shipments.id} and ${amountRequests.status} = 'approved'
    and ${amountRequests.askedBy} is not null and ${amountRequests.after} = ${shipments.codAmount})`;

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
      .where(and(eq(cases.branchId, branchId), eq(cases.kind, "missing"), isNull(cases.closedAt)))
      .orderBy(asc(cases.openedAt))
      .limit(SHOWN),
  );
}

/** ما عند المندوب يصل الدعم في تذكرة */
async function lateChanges(tx: Tx, branchId: number): Promise<Finding> {
  return counted(
    await tx
      .select({ id: shipments.number, label: shipments.number, total: TOTAL })
      .from(shipmentChanges)
      .innerJoin(shipments, eq(shipments.id, shipmentChanges.shipmentId))
      .where(
        and(
          eq(shipmentChanges.branchId, branchId),
          eq(shipmentChanges.status, "waiting"),
          ne(shipmentChanges.place, "courier"),
          isNotNull(shipmentChanges.lateAt),
        ),
      )
      .orderBy(asc(shipmentChanges.dueAt))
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

      const work: Record<Exclude<BranchAlertKind, CashAlertKind>, Finding> = {
        courier_reports: await waitingReports(tx, branchId),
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
        substitute_codes: await substituteCodes(tx, branchId),
        late_photos: await latePhotos(tx, branchId),
        missing: await missingIn(tx, branchId),
        late_changes: await lateChanges(tx, branchId),
        new_devices: await newDevices(tx, branchId),
        value_checks: await valueChecks(tx, branchId),
        late_pickups: await latePickups(tx, branchId),
        late_counts: await lateCounts(tx, branchId),
        stopped_links: await stoppedLinks(tx, branchId),
        carrier_news: await lateCarrierNews(tx, branchId),
        left_partners: await leftPartners(tx, branchId),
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
        not_returned: await shipmentsWhere(
          tx,
          and(
            eq(shipments.currentBranchId, branchId),
            eq(shipments.status, "out_for_delivery"),
            isNotNull(shipments.notReachedAt),
            IS_PROMISED,
          ),
          shipments.notReachedAt,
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
      const found = { ...work, ...(await cashAlerts(tx, actor, branchId, rules)) };
      return BRANCH_ALERT_KINDS.flatMap((kind) => {
        const finding = found[kind];
        if (!finding?.count) return [];
        return [{ kind, ...finding, ...(kind === "idle" && { idleHours: rules.idleHours }) }];
      });
    });
  }
}
