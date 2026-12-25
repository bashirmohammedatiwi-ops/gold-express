/** اختيار السعر الساري لشحنة. القاعدة نفسها في الإنشاء والمعاينة */
import type { FeeSource } from "@dahab/shared";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { feeShares } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

interface FeeQuery {
  merchantId: number;
  storeId: number | null;
  priceListId: number | null;
  originBranchId: number;
  area: { id: number; isCenter: boolean; branchId: number };
  /** وقت إنشاء الشحنة، حتى لا يغيرها سعر جديد */
  at: Date;
}

interface PricedFee {
  fee: number;
  feeSource: FeeSource;
  agreementId: number | null;
  destinationShare: number;
}

/** الأجرة ومصدرها، وما يُحسب منها لأداء فرع التوصيل. غياب القياس لا يوقف إنشاء شحنة */
export async function priceShipment(tx: Tx, q: FeeQuery): Promise<PricedFee> {
  const at = q.at.toISOString();
  const { rows } = await tx.execute<{
    fee: string;
    source: FeeSource;
    agreement_id: number | null;
  }>(sql`select * from price_for(
    ${q.merchantId}::int, ${q.storeId}::int, ${q.priceListId}::int, ${q.originBranchId}::int,
    ${q.area.id}::int, ${at}::timestamptz)`);
  const [price] = rows;
  if (!price) {
    throw new AppError(409, "no_price", "لا يوجد سعر لهذه الوجهة. أضفه من صفحة الأسعار", {
      areaId: "لا يوجد سعر لهذه الوجهة",
    });
  }
  const [shares] = await tx
    .select()
    .from(feeShares)
    .where(
      and(
        eq(feeShares.isCenter, q.area.isCenter),
        or(eq(feeShares.branchId, q.area.branchId), isNull(feeShares.branchId)),
        sql`${feeShares.effectiveFrom} <= ${at}::timestamptz`,
      ),
    )
    .orderBy(sql`${feeShares.branchId} is null`, desc(feeShares.effectiveFrom), desc(feeShares.id))
    .limit(1);
  return {
    fee: Number(price.fee),
    feeSource: price.source,
    agreementId: price.agreement_id,
    destinationShare: shares?.destinationShare ?? 0,
  };
}
