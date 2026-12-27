/** أرقام الشركة في القائمة وفي ملفها: ما بعهدتها، وما سكتت عنه، وأداؤها */
import { addDays, CARRIER_SILENT_HOURS, type CarrierPerformance, isoDayOf } from "@dahab/shared";
import { and, eq, gte, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  carrierDays,
  carrierLines,
  carrierParcels,
  carrierSettlements,
  carrierUpdates,
} from "../../db/schema/index.ts";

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

const PERFORMANCE_DAYS = 30;
const averageHours = (hours: SQL, count: SQL) =>
  sql<number | null>`round(sum(${hours})::numeric / nullif(sum(${count}), 0))::int`;

/** من مجاميع أيامها، فلا يطول فتح ملفها مع تاريخها. قد تتأخر ساعة عما حدث الآن */
export async function performanceOf(tx: Tx, id: number): Promise<CarrierPerformance> {
  return elevated(tx, async () => {
    const from = addDays(isoDayOf(new Date()), -PERFORMANCE_DAYS);
    const work = onlyRow(
      await tx
        .select({
          finished: sql<number>`coalesce(sum(${carrierDays.finished}), 0)::int`,
          delivered: sql<number>`coalesce(sum(${carrierDays.delivered}), 0)::int`,
          deliverHours: averageHours(
            sql`${carrierDays.deliverHours}`,
            sql`${carrierDays.delivered}`,
          ),
        })
        .from(carrierDays)
        .where(and(eq(carrierDays.carrierId, id), gte(carrierDays.day, from))),
    );
    const { deliveries, waitedHours } = carrierSettlements;
    const pay = onlyRow(
      await tx
        .select({ payHours: averageHours(sql`${deliveries} * ${waitedHours}`, sql`${deliveries}`) })
        .from(carrierSettlements)
        .where(
          and(
            eq(carrierSettlements.carrierId, id),
            gte(sql`${carrierSettlements.at}`, sql`${from}::date`),
          ),
        ),
    );
    return { ...work, ...pay };
  });
}
