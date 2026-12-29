/** صفحة شحنة تجريبية: يرى المبرمج ما سيراه زبون متجره، ولا شيء يُطلب منها */
import { isoDayOf, type Tracking, trackState, trackSteps } from "@dahab/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchants, stores, testShipments } from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";

export const TEST_NUMBER = /^TEST-/;

export const viewTest = (db: Db, number: string): Promise<Tracking> =>
  db.asSystem(async (tx) => {
    const [found] = await tx
      .select({ row: testShipments, merchantName: merchants.name, storeName: stores.name })
      .from(testShipments)
      .innerJoin(merchants, eq(merchants.id, testShipments.merchantId))
      .leftJoin(stores, eq(stores.id, testShipments.storeId))
      .where(eq(testShipments.number, number));
    if (!found) throw notFound("الشحنة");
    const { shipment } = found.row;
    const today = isoDayOf(new Date());
    const isOut = shipment.status === "out_for_delivery";
    const isDone = shipment.status === "delivered" || shipment.status === "partially_delivered";
    const facts = {
      ...{
        status: shipment.status,
        direction: "forward" as const,
        isMissing: false,
        isUnmoved: false,
      },
      returnDecided: shipment.is_returning,
    };
    return {
      ...{ number, isTest: true, shopName: found.storeName ?? found.merchantName },
      ...trackState({
        ...facts,
        today,
        hasFailed: shipment.failure_reason !== null,
        comesOn: isOut ? today : null,
      }),
      steps: trackSteps({ ...facts, crossesBranches: false, hasArrived: false }),
      ...{ amount: shipment.cod_amount, mayOpen: isDone ? null : shipment.allow_open },
      deliveredAt: isDone ? shipment.status_changed_at : null,
      ...{
        comesOn: null,
        hours: null,
        courier: null,
        place: null,
        days: [],
        askedDay: null,
        problems: [],
      },
      ...{ parcel: null, siblings: [] },
      ...{ hasReceipt: false, isStopped: false, helpPhone: null, reports: [] },
    };
  });
