/** اختيار السعر الساري لشحنة. القاعدة نفسها في الإنشاء والمعاينة */
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { feeShares } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

interface FeeQuery {
  merchantId: number;
  priceListId: number | null;
  originBranchId: number;
  area: { governorate: string; isCenter: boolean; branchId: number };
  /** وقت إنشاء الشحنة، حتى لا يغيرها سعر جديد */
  at: Date;
}

interface PricedFee {
  fee: number;
  destinationShare: number;
}

/** الأجرة، وما يُحسب منها لأداء فرع التوصيل. غياب القياس لا يوقف إنشاء شحنة */
export async function priceShipment(tx: Tx, q: FeeQuery): Promise<PricedFee> {
  const at = q.at.toISOString();
  const { governorate, isCenter, branchId } = q.area;
  const result = await tx.execute<{ fee: string | null }>(sql`select price_for(
    ${q.merchantId}::int, ${q.priceListId}::int, ${q.originBranchId}::int,
    ${governorate}, ${isCenter}::boolean, ${at}::timestamptz) as fee`);
  const { fee } = onlyRow(result.rows);
  if (fee === null) {
    throw new AppError(409, "no_price", "لا يوجد سعر لهذه الوجهة. أضفه من صفحة الأسعار", {
      areaId: "لا يوجد سعر لهذه الوجهة",
    });
  }
  const [shares] = await tx
    .select()
    .from(feeShares)
    .where(
      and(
        eq(feeShares.isCenter, isCenter),
        or(eq(feeShares.branchId, branchId), isNull(feeShares.branchId)),
        sql`${feeShares.effectiveFrom} <= ${at}::timestamptz`,
      ),
    )
    .orderBy(sql`${feeShares.branchId} is null`, desc(feeShares.effectiveFrom), desc(feeShares.id))
    .limit(1);
  return {
    fee: Number(fee),
    destinationShare: Math.min(shares?.destinationShare ?? 0, Number(fee)),
  };
}
