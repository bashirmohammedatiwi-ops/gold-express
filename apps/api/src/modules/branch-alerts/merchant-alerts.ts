/** ما ينتظره التجار من الفرع: مندوب لم يصل، أو كشف خرج به ولم يعد جوابه */
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  handovers,
  merchantKeys,
  merchantMembers,
  merchants,
  pickupChecks,
  pickups,
  shipments,
  webhooks,
} from "../../db/schema/index.ts";
import { counted, type Finding, hoursAgo, SHOWN, TOTAL } from "./finding.ts";

/** راجع مع مندوب منذ يوم بلا جواب قد يكون ضاع بينهما */
const COUNT_HOURS = 24;

export const latePickups = (tx: Tx, branchId: number): Promise<Finding> =>
  elevated(tx, async () =>
    counted(
      await tx
        .select({ id: sql<string>`${pickups.id}::text`, label: merchants.name, total: TOTAL })
        .from(pickups)
        .innerJoin(merchants, eq(merchants.id, pickups.merchantId))
        .where(
          and(
            eq(pickups.branchId, branchId),
            isNull(pickups.endedAt),
            lt(pickups.dueAt, new Date()),
          ),
        )
        .orderBy(asc(pickups.dueAt))
        .limit(SHOWN),
    ),
  );

/** المندوب واقف عند التاجر، ولا يأخذها قبل أن يوافق المدير */
export const valueChecks = (tx: Tx, branchId: number): Promise<Finding> =>
  elevated(tx, async () =>
    counted(
      await tx
        .select({
          id: sql<string>`${pickupChecks.id}::text`,
          label: sql<string>`${shipments.number} || '، عند ' || ${merchants.name}`,
          total: TOTAL,
        })
        .from(pickupChecks)
        .innerJoin(shipments, eq(shipments.id, pickupChecks.shipmentId))
        .innerJoin(handovers, eq(handovers.id, pickupChecks.handoverId))
        .innerJoin(merchants, eq(merchants.id, handovers.merchantId))
        .where(
          and(
            eq(handovers.branchId, branchId),
            eq(pickupChecks.kind, "value"),
            pickupChecks.isOpen,
            isNotNull(pickupChecks.photo),
          ),
        )
        .orderBy(asc(pickupChecks.id))
        .limit(SHOWN),
    ),
  );

/** مفتاح أوقفناه لاستعمال غريب، أو سيرفر لا يستقبل إشعاراتنا منذ أيام. قد لا يعرف التاجر */
export const stoppedLinks = (tx: Tx, branchId: number): Promise<Finding> =>
  elevated(tx, async () =>
    counted(
      await tx
        .select({
          id: sql<string>`${merchants.id}::text`,
          label: sql<string>`${merchants.name} || '، ' || ${merchantKeys.name}`,
          total: TOTAL,
        })
        .from(merchantKeys)
        .innerJoin(merchantMembers, eq(merchantMembers.id, merchantKeys.memberId))
        .innerJoin(merchants, eq(merchants.id, merchantKeys.merchantId))
        .leftJoin(webhooks, eq(webhooks.keyId, merchantKeys.memberId))
        .where(
          and(
            eq(merchants.branchId, branchId),
            eq(merchantKeys.mode, "live"),
            isNull(merchantMembers.stoppedAt),
            or(isNotNull(merchantKeys.pausedAt), isNotNull(webhooks.pausedAt)),
          ),
        )
        .orderBy(asc(merchantKeys.memberId))
        .limit(SHOWN),
    ),
  );

export const lateCounts = (tx: Tx, branchId: number): Promise<Finding> =>
  elevated(tx, async () =>
    counted(
      await tx
        .select({
          id: sql<string>`${handovers.id}::text`,
          label: sql<string>`${merchants.name} || coalesce('، مع ' || ${handovers.courierName}, '')`,
          total: TOTAL,
        })
        .from(handovers)
        .innerJoin(merchants, eq(merchants.id, handovers.merchantId))
        .where(
          and(
            eq(handovers.branchId, branchId),
            eq(handovers.status, "confirming"),
            lt(handovers.sentAt, hoursAgo(COUNT_HOURS)),
          ),
        )
        .orderBy(asc(handovers.sentAt))
        .limit(SHOWN),
    ),
  );
