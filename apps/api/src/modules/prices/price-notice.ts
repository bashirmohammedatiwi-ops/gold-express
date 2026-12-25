/** الإشعار قبل الرفع: هل يرفع هذا التغيير سعراً يدفعه تاجر اليوم؟ */
import { PRICE_NOTICE_DAYS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";

const DAY_MS = 86_400_000;
export const hasNotice = (startsAt: Date): boolean =>
  startsAt.getTime() - Date.now() >= PRICE_NOTICE_DAYS * DAY_MS;

/** سعر وجهة في قائمة أو في السعر العام. null إذا لم يوجد لها سعر أو منطقة */
export async function listedFee(
  tx: Tx,
  target: {
    priceListId: number | null;
    originBranchId: number | null;
    governorate: string;
    isCenter: boolean;
  },
  at: Date,
): Promise<number | null> {
  const { rows } = await tx.execute<{ fee: string | null }>(sql`
    select p.fee from areas a
    cross join lateral price_for(null, null, ${target.priceListId}::int,
      ${target.originBranchId}::int, a.id, ${at.toISOString()}::timestamptz) p
    where a.governorate = ${target.governorate} and a.is_center = ${target.isCenter}
      and a.is_active
    limit 1`);
  const fee = rows[0]?.fee ?? null;
  return fee === null ? null : Number(fee);
}

/** من أين تخرج شحنات التاجر وبأي قائمة */
interface Sender {
  merchantId: number;
  storeId: number | null;
  priceListId: number | null;
  originBranchId: number;
}

/** هل ترتفع أجرة أي منطقة على هذا التاجر إذا تغيرت قائمته أو تغير فرع متجره؟ */
export async function raisesFees(tx: Tx, before: Sender, after: Sender): Promise<boolean> {
  const fees = (s: Sender) => sql`price_for(${s.merchantId}::int, ${s.storeId}::int,
    ${s.priceListId}::int, ${s.originBranchId}::int, a.id, now())`;
  const { rows } = await tx.execute<{ raised: boolean }>(sql`
    select exists (
      select 1 from areas a
      cross join lateral ${fees(before)} old
      cross join lateral ${fees(after)} new
      where a.is_active and new.fee > old.fee
    ) as raised`);
  return onlyRow(rows).raised;
}
