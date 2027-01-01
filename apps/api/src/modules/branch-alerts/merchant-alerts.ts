/** ما ينتظره التجار من الفرع: مندوب لم يصل، أو كشف خرج به ولم يعد جوابه */
import {
  and,
  asc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  handovers,
  merchantKeys,
  merchantMembers,
  merchants,
  partnerLinks,
  pickupChecks,
  pickups,
  shipments,
  webhooks,
} from "../../db/schema/index.ts";
import { counted, type Finding, hoursAgo, SHOWN, TOTAL } from "./finding.ts";

/** راجع مع مندوب منذ يوم بلا جواب قد يكون ضاع بينهما */
const COUNT_HOURS = 24;

const pickupsWhere = (tx: Tx, branchId: number, where: SQL | undefined): Promise<Finding> =>
  elevated(tx, async () =>
    counted(
      await tx
        .select({ id: sql<string>`${pickups.id}::text`, label: merchants.name, total: TOTAL })
        .from(pickups)
        .innerJoin(merchants, eq(merchants.id, pickups.merchantId))
        .where(and(eq(pickups.branchId, branchId), isNull(pickups.endedAt), where))
        .orderBy(asc(pickups.dueAt))
        .limit(SHOWN),
    ),
  );

export const latePickups = (tx: Tx, branchId: number): Promise<Finding> =>
  pickupsWhere(tx, branchId, lt(pickups.dueAt, new Date()));

/** لا يعرف أحد بالطلب قبل أن يُسند. ننبه عليه قبل أن يفوت موعده، وما فات يعدّه latePickups وحده */
export const openPickups = (tx: Tx, branchId: number): Promise<Finding> =>
  pickupsWhere(tx, branchId, and(isNull(pickups.courierId), gte(pickups.dueAt, new Date())));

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

/** اختفى الشريك من عمله وبقي ماله يخرج له. هل يُدفع له مباشرة؟ تقرره الإدارة من صفحة ماله */
export const leftPartners = (tx: Tx, branchId: number): Promise<Finding> =>
  elevated(tx, async () => {
    const isStillHis = tx
      .select({ one: sql`1` })
      .from(partnerLinks)
      .where(
        and(
          eq(partnerLinks.partnerId, merchants.payeeId),
          eq(partnerLinks.merchantId, merchants.id),
          eq(partnerLinks.status, "active"),
        ),
      );
    return counted(
      await tx
        .select({ id: sql<string>`${merchants.id}::text`, label: merchants.name, total: TOTAL })
        .from(merchants)
        .where(
          and(
            eq(merchants.branchId, branchId),
            isNotNull(merchants.payeeId),
            isNull(merchants.mergedInto),
            notExists(isStillHis),
          ),
        )
        .orderBy(asc(merchants.id))
        .limit(SHOWN),
    );
  });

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
