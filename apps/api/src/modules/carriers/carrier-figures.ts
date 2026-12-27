/** أرقام الشركة في القائمة وفي ملفها: ما بعهدتها، وما سكتت عنه، وأداؤها */
import { CARRIER_SILENT_HOURS, type CarrierPerformance } from "@dahab/shared";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  carrierLines,
  carrierParcels,
  carrierSettlements,
  carrierUpdates,
  shipments,
} from "../../db/schema/index.ts";
import { IS_DELIVERED } from "../../lib/scope.ts";

export const IS_SILENT = sql`${carrierParcels.heardAt}
  < now() - make_interval(hours => ${sql.raw(String(CARRIER_SILENT_HOURS))})`;

interface CarrierCounts {
  held: number;
  silent: number;
  unknownCodes: number;
  unknownParcels: number;
  disputedLines: number;
}
const NONE: CarrierCounts = {
  ...{ held: 0, silent: 0, unknownCodes: 0, unknownParcels: 0, disputedLines: 0 },
};

/** بنطاق من يسأل: الفرع يعدّ شحناته، والإدارة كلها. المختلف عليه لمن يرى المال */
export async function countsOf(tx: Tx, ids: number[]): Promise<(id: number) => CarrierCounts> {
  if (ids.length === 0) return () => NONE;
  const held = await tx
    .select({
      id: carrierParcels.carrierId,
      held: sql<number>`count(*)::int`,
      silent: sql<number>`count(*) filter (where ${IS_SILENT})::int`,
    })
    .from(carrierParcels)
    .where(and(inArray(carrierParcels.carrierId, ids), eq(carrierParcels.status, "held")))
    .groupBy(carrierParcels.carrierId);
  const unknown = await tx
    .select({
      id: carrierUpdates.carrierId,
      unknownCodes: sql<number>`count(distinct ${carrierUpdates.code})::int`,
      unknownParcels: sql<number>`count(distinct ${carrierUpdates.parcelId})::int`,
    })
    .from(carrierUpdates)
    .where(
      and(
        inArray(carrierUpdates.carrierId, ids),
        eq(carrierUpdates.status, "unknown"),
        isNull(carrierUpdates.seenAt),
      ),
    )
    .groupBy(carrierUpdates.carrierId);
  const disputed = await tx
    .select({ id: carrierLines.carrierId, disputedLines: sql<number>`count(*)::int` })
    .from(carrierLines)
    .where(
      and(
        inArray(carrierLines.carrierId, ids),
        carrierLines.isDisputed,
        isNull(carrierLines.settlementId),
        isNull(carrierLines.voidAt),
      ),
    )
    .groupBy(carrierLines.carrierId);
  return (id) => {
    const { id: _, ...counts } = {
      ...{ ...NONE, id },
      ...held.find((row) => row.id === id),
      ...unknown.find((row) => row.id === id),
      ...disputed.find((row) => row.id === id),
    };
    return counts;
  };
}

const hoursBetween = (from: ReturnType<typeof sql>, to: ReturnType<typeof sql>) =>
  sql<number | null>`round(avg(extract(epoch from ${to} - ${from}) / 3600))::int`;
const MONTH = sql`now() - interval '30 days'`;

export async function performanceOf(tx: Tx, id: number): Promise<CarrierPerformance> {
  return elevated(tx, async () => {
    const work = onlyRow(
      await tx
        .select({
          finished: sql<number>`count(*)::int`,
          delivered: sql<number>`count(*) filter (where ${IS_DELIVERED})::int`,
          deliverHours: hoursBetween(
            sql`${carrierParcels.confirmedAt}`,
            sql`case when ${IS_DELIVERED} then ${carrierParcels.endedAt} end`,
          ),
        })
        .from(carrierParcels)
        .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
        .where(
          and(
            eq(carrierParcels.carrierId, id),
            eq(carrierParcels.status, "ended"),
            sql`${carrierParcels.endedAt} > ${MONTH}`,
          ),
        ),
    );
    const pay = onlyRow(
      await tx
        .select({
          payHours: hoursBetween(sql`${carrierLines.at}`, sql`${carrierSettlements.at}`),
        })
        .from(carrierLines)
        .innerJoin(carrierSettlements, eq(carrierSettlements.id, carrierLines.settlementId))
        .where(
          and(
            eq(carrierLines.carrierId, id),
            eq(carrierLines.kind, "delivery"),
            sql`${carrierSettlements.at} > ${MONTH}`,
          ),
        ),
    );
    return { ...work, ...pay };
  });
}
