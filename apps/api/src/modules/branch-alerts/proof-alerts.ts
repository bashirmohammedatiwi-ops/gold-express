/** تسليم ينظر فيه مدير الفرع: ثبت برمز من عندنا لا من الزبون، أو لم تصل صورته */
import { and, asc, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { deliveryCodes, shipmentPhotos, shipments, users } from "../../db/schema/index.ts";
import { TODAY } from "../../lib/today.ts";
import { counted, type Finding, hoursAgo, SHOWN, TOTAL } from "./finding.ts";

/** ينتهي يومه ويعود إلى شبكة الفرع قبلها */
const PHOTO_HOURS = 12;

const withCourier = sql<string>`${shipments.number} || ' مع ' || ${users.fullName}`;

/** من يتكرر اسمه فيها يُفحص */
export const substituteCodes = async (tx: Tx, branchId: number): Promise<Finding> =>
  counted(
    await tx
      .select({ id: shipments.number, label: withCourier, total: TOTAL })
      .from(deliveryCodes)
      .innerJoin(shipments, eq(shipments.id, deliveryCodes.shipmentId))
      .innerJoin(users, eq(users.id, deliveryCodes.courierId))
      .where(
        and(
          eq(deliveryCodes.way, "substitute"),
          gte(deliveryCodes.usedAt, TODAY),
          eq(shipments.currentBranchId, branchId),
        ),
      )
      .orderBy(desc(deliveryCodes.usedAt))
      .limit(SHOWN),
  );

export const latePhotos = async (tx: Tx, branchId: number): Promise<Finding> =>
  counted(
    await tx
      .select({ id: shipments.number, label: withCourier, total: TOTAL })
      .from(shipmentPhotos)
      .innerJoin(shipments, eq(shipments.id, shipmentPhotos.shipmentId))
      .innerJoin(users, eq(users.id, shipmentPhotos.courierId))
      .where(
        and(
          isNull(shipmentPhotos.photoId),
          lt(shipmentPhotos.createdAt, hoursAgo(PHOTO_HOURS)),
          eq(shipments.currentBranchId, branchId),
        ),
      )
      .orderBy(asc(shipmentPhotos.createdAt))
      .limit(SHOWN),
  );
