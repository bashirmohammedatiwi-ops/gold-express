/**
 * «كلفة النقل»: ما كلّفته الرحلات التي انطلقت في هذه الأيام، على المسار أو على فرع الانطلاق.
 * هي كلفة على الشركة وليست ديناً بين فرعين، ولا تدخل الدفتر: ما يُدفع منها يُكتب مصروفاً.
 */
import {
  REPORT_ROWS,
  TRANSPORT_CATEGORIES,
  type TransportReport,
  type TransportReportQuery,
  type TransportRow,
} from "@dahab/shared";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { expenses, trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { sumFields } from "../dashboard/figures.ts";
import { inPlace } from "../reports/report-places.ts";
import { onDays } from "../shipments/shipment-filters.ts";

const COUNTED = ["trips", "shipments", "outskirts", "cost", "changed", "uncosted"] as const;
const COUNTS = {
  trips: sql<number>`count(*)::int`,
  shipments: sql<number>`coalesce(sum(${trips.centerCount} + ${trips.outskirtsCount}), 0)::int`,
  outskirts: sql<number>`coalesce(sum(${trips.outskirtsCount}), 0)::int`,
  cost: sql<number>`coalesce(sum(${trips.cost}), 0)`.mapWith(Number),
  changed: sql<number>`(count(*) filter (where ${trips.costNote} is not null))::int`,
  uncosted: sql<number>`(count(*) filter (where ${trips.cost} is null))::int`,
};

export const transportReport = (
  db: Db,
  actor: Actor,
  query: TransportReportQuery,
  size = REPORT_ROWS,
): Promise<TransportReport> =>
  db.asActor(actor, async (tx) => {
    const isRoute = query.by === "route";
    const found = await tx
      .select({
        fromBranchId: trips.fromBranchId,
        fromBranchName: branchNameOf(trips.fromBranchId),
        toBranchId: isRoute ? sql<number | null>`${trips.toBranchId}` : sql<null>`null`,
        toBranchName: isRoute ? sql<string | null>`${branchNameOf(trips.toBranchId)}` : NO_NAME,
        ...COUNTS,
      })
      .from(trips)
      .where(
        and(
          ...onDays(trips.leftAt, query.from, query.to),
          inPlace(actor, trips.fromBranchId, query),
        ),
      )
      .groupBy(trips.fromBranchId, ...(isRoute ? [trips.toBranchId] : []));
    const paid = isRoute ? null : await paidOf(tx, actor, query);
    const rows: TransportRow[] = found.map((row) => ({
      ...row,
      paid: paid && (paid.get(row.fromBranchId)?.amount ?? 0),
    }));
    // دفع على النقل ولم تخرج منه رحلة مسجلة
    for (const { branchId, name, amount } of paid?.values() ?? []) {
      if (found.some((row) => row.fromBranchId === branchId)) continue;
      const nowhere = { toBranchId: null, toBranchName: null };
      rows.push({
        ...{ fromBranchId: branchId, fromBranchName: name, ...nowhere },
        ...NO_TRIPS,
        paid: amount,
      });
    }
    rows.sort((a, b) => b.cost - a.cost || b.trips - a.trips || a.fromBranchId - b.fromBranchId);
    return {
      items: rows.slice((query.page - 1) * size, query.page * size),
      total: {
        ...sumFields(rows, COUNTED),
        paid: paid && [...paid.values()].reduce((sum, { amount }) => sum + amount, 0),
      },
      rows: rows.length,
    };
  });
const NO_NAME = sql<null>`null`;
const NO_TRIPS = { trips: 0, shipments: 0, outskirts: 0, cost: 0, changed: 0, uncosted: 0 };

/** ما دفعه كل فرع نقداً على النقل، بيوم دفعه كما في الدفتر */
async function paidOf(tx: Tx, actor: Actor, query: TransportReportQuery) {
  const rows = await tx
    .select({
      branchId: sql<number>`${expenses.branchId}`,
      name: sql<string>`${branchNameOf(expenses.branchId)}`,
      amount: sql<number>`sum(${expenses.amount})`.mapWith(Number),
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.status, "paid"),
        isNotNull(expenses.branchId),
        inArray(expenses.category, [...TRANSPORT_CATEGORIES]),
        ...onDays(expenses.paidAt, query.from, query.to),
        inPlace(actor, expenses.branchId, query),
      ),
    )
    .groupBy(expenses.branchId);
  return new Map(rows.map((row) => [row.branchId, row]));
}
