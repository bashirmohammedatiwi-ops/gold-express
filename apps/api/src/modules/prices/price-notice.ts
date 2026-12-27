/** الإشعار قبل الرفع: هل يرفع هذا التغيير سعراً يدفعه تاجر، اليوم أو قبل نهاية مدة الإشعار؟ */
import { PRICE_NOTICE_DAYS } from "@dahab/shared";
import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { prices } from "../../db/schema/index.ts";

const DAY_MS = 86_400_000;
export const hasNotice = (startsAt: Date): boolean =>
  startsAt.getTime() - Date.now() >= PRICE_NOTICE_DAYS * DAY_MS;

/** ما يبدأ قبل نهاية مدة الإشعار يُعامل كأنه اليوم، فلا يدخل رفع مسجل ليوم غد من باب النقل */
const IN_NOTICE = sql`now() + make_interval(days => ${PRICE_NOTICE_DAYS})`;

/** سعر جديد في قائمة وربط تاجر بها لا يجريان معاً، فلا يفوت أحدهما فحص الآخر */
export const lockPriceList = (tx: Tx, id: number) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('price_list'), ${id})`);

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

/** آخر ما دُفع لوجهة انتهى سعرها. إنهاء السعر ثم وضع أعلى منه رفعٌ يحتاج الإشعار نفسه */
export async function endedFee(
  tx: Tx,
  target: Parameters<typeof listedFee>[1],
  at: Date,
): Promise<number | null> {
  const ends = await tx
    .selectDistinct({ at: prices.effectiveFrom })
    .from(prices)
    .where(
      and(
        ...[eq(prices.isCenter, target.isCenter), isNull(prices.fee)],
        sql`${prices.governorate} = ${target.governorate}`,
        lte(prices.effectiveFrom, at),
      ),
    )
    .orderBy(desc(prices.effectiveFrom));
  for (const end of ends) {
    const fee = await listedFee(tx, target, new Date(end.at.getTime() - 1));
    if (fee !== null) return fee;
  }
  return null;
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
    ${s.priceListId}::int, ${s.originBranchId}::int, a.id, t.at)`;
  const lists = [before.priceListId, after.priceListId].filter((id) => id !== null);
  const { rows } = await tx.execute<{ raised: boolean }>(sql`
    select exists (
      select 1 from areas a
      cross join price_moments(${IN_NOTICE}, ${sql.param(lists)}::int[], ${after.merchantId}::int) t (at)
      cross join lateral ${fees(before)} old
      cross join lateral ${fees(after)} new
      where a.is_active and new.fee > old.fee
    ) as raised`);
  return onlyRow(rows).raised;
}

/** ما حُسب من قبل في المعاملة نفسها، والأسعار لا تتغير فيها */
export type ZoneFees = Map<string, Map<string, number>>;

/** ما يدفعه كل مرسل لمنطقة، الآن وعند كل تغير قريب. من لا اتفاق له يدفع كغيره على قائمته ومن فرعه، فيُحسب مرة واحدة */
export async function feesTo(
  tx: Tx,
  { id, governorate, isCenter }: { id: number; governorate: string; isCenter: boolean },
  known: ZoneFees,
): Promise<Map<string, number>> {
  const { rows: own } = await elevated(tx, () =>
    tx.execute<{ priced: boolean }>(
      sql`select exists (select 1 from agreement_rates where area_id = ${id}) as priced`,
    ),
  );
  // منطقة لها سعر في اتفاق تُحسب وحدها. غيرها بسعر موقعها
  const zone = onlyRow(own).priced
    ? `${id} ${governorate} ${isCenter}`
    : `${governorate} ${isCenter}`;
  const before = known.get(zone);
  if (before) return before;
  const { rows } = await tx.execute<{ sender: string; fee: string }>(sql`
    with senders as (
      select distinct case when d.has_deal then m.id end as merchant,
        case when d.has_deal then s.id end as store, m.price_list_id as list,
        coalesce(s.branch_id, m.branch_id) as origin
      from merchants m
      left join stores s on s.merchant_id = m.id and s.is_active
      cross join lateral (select exists (
        select 1 from agreements a where a.merchant_id = m.id and a.status = 'agreed'
          and (a.ends_at is null or a.ends_at > now())
      ) as has_deal) d
    )
    select concat_ws(':', coalesce(merchant, 0), coalesce(store, 0), coalesce(list, 0), origin, t.at)
        as sender, p.fee
    from senders
    cross join price_moments(${IN_NOTICE}, null, null) t (at)
    cross join lateral price_for(merchant, store, list, origin, ${id}::int, t.at) p`);
  const fees = new Map(rows.map(({ sender, fee }) => [sender, Number(fee)]));
  known.set(zone, fees);
  return fees;
}
