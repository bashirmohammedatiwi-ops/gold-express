/** خبر من شركة لم نستطع تطبيقه: المتابعة أولاً، وبعد يوم يصل مدير الفرع */
import { and, asc, eq, isNull, lt } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { carrierParcels, carrierUpdates, shipments } from "../../db/schema/index.ts";
import { counted, type Finding, hoursAgo, SHOWN, TOTAL } from "./finding.ts";

const NEWS_HOURS = 24;

export const lateCarrierNews = (tx: Tx, branchId: number): Promise<Finding> =>
  elevated(tx, async () =>
    counted(
      await tx
        .select({ id: shipments.number, label: shipments.number, total: TOTAL })
        .from(carrierUpdates)
        .innerJoin(carrierParcels, eq(carrierParcels.id, carrierUpdates.parcelId))
        .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
        .where(
          and(
            eq(carrierUpdates.branchId, branchId),
            eq(carrierUpdates.status, "refused"),
            isNull(carrierUpdates.seenAt),
            lt(carrierUpdates.createdAt, hoursAgo(NEWS_HOURS)),
          ),
        )
        .groupBy(shipments.id)
        .orderBy(asc(shipments.id))
        .limit(SHOWN),
    ),
  );
