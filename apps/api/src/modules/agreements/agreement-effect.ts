/** سريان الاتفاق، وأثره قبل أن يسري */
import type { AgreementImpact } from "@dahab/shared";
import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { agreements } from "../../db/schema/index.ts";
import type { AgreementRow } from "./agreement-view.ts";

/** اتفاقات الجهة نفسها، تاجراً كانت أو متجراً، التي لم تنتهِ في هذا الوقت */
const inForceFor = ({ merchantId, storeId }: AgreementRow, at: Date) =>
  and(
    eq(agreements.merchantId, merchantId),
    storeId === null ? isNull(agreements.storeId) : eq(agreements.storeId, storeId),
    eq(agreements.status, "agreed"),
    or(isNull(agreements.endsAt), gt(agreements.endsAt, at)),
  );

/** يبدأ عند الأبعد من التاريخ المتفق عليه والآن، فلا يمس شحنة سبقته */
export const startOf = (row: AgreementRow, now: Date): Date =>
  row.startsAt !== null && row.startsAt > now ? row.startsAt : now;

/** النسخة السابقة للجهة نفسها تنتهي لحظة تبدأ الجديدة */
export async function endPrevious(tx: Tx, row: AgreementRow, at: Date): Promise<void> {
  await tx
    .update(agreements)
    .set({ endsAt: sql`greatest(${agreements.startsAt}, ${at.toISOString()}::timestamptz)` })
    .where(inForceFor(row, at));
}

/** يقارن أسعار التاجر الآن بأسعاره لو سرى الاتفاق، لكل متجر يشمله ولكل منطقة */
export async function impactOf(tx: Tx, row: AgreementRow): Promise<AgreementImpact> {
  const at = startOf(row, new Date());
  const [previous] = await tx
    .select({ returnFee: agreements.returnFee })
    .from(agreements)
    .where(and(inForceFor(row, at), lte(agreements.startsAt, at)));
  const wasReturnFee = previous?.returnFee ?? null;

  const { rows } = await tx.execute<{
    covered: number;
    raised: number;
    needs_company: boolean;
    shipments: string;
    before: string;
    after: string;
    general: string;
    at_floor: string | null;
  }>(sql`
    with senders as (
      select m.id as merchant_id, m.price_list_id, s.id as store_id,
        coalesce(s.branch_id, m.branch_id) as origin
      from merchants m left join stores s on s.merchant_id = m.id and s.is_active
      where m.id = ${row.merchantId}
        and (${row.storeId}::int is null or s.id = ${row.storeId})
    ), volume as (
      select store_id, area_id, count(*) as n from shipments
      where merchant_id = ${row.merchantId} and created_at > now() - interval '30 days'
      group by 1, 2
    ), compared as (
      select a.id as area_id, coalesce(v.n, 0) as n, old.fee as before, new.fee as after,
        new.agreement_id, general.fee as general,
        case when new.agreement_id = ${row.id} then floor_of(s.origin, a.governorate, a.is_center)
          else new.fee end as floor
      from senders s
      cross join areas a
      cross join (select ${at.toISOString()}::timestamptz as at) t
      left join volume v on v.area_id = a.id and v.store_id is not distinct from s.store_id
      left join lateral
        price_for(s.merchant_id, s.store_id, s.price_list_id, s.origin, a.id, t.at) old on true
      left join lateral
        price_for(s.merchant_id, s.store_id, s.price_list_id, s.origin, a.id, t.at, ${row.id}) new
        on true
      left join lateral price_for(null, null, null, s.origin, a.id, t.at) general on true
      where a.is_active
    )
    select
      count(distinct area_id) filter (where agreement_id = ${row.id})::int as covered,
      count(distinct area_id) filter (where after > before)::int as raised,
      exists (select agreements_below_floor(${row.id}::int)) as needs_company,
      coalesce(sum(n), 0) as shipments,
      coalesce(sum(n * before), 0) as before,
      coalesce(sum(n * after), 0) as after,
      coalesce(sum(n * general), 0) as general,
      case when bool_or(floor > after) and not bool_or(n > 0 and floor is null)
        then sum(n * greatest(after, floor)) end as at_floor
    from compared`);
  const found = onlyRow(rows);
  return {
    coveredAreas: found.covered,
    raisedAreas: found.raised,
    raisesReturnFee:
      wasReturnFee !== null && (row.returnFee === null || row.returnFee > wasReturnFee),
    needsCompany: found.needs_company,
    shipments: Number(found.shipments),
    before: Number(found.before),
    after: Number(found.after),
    general: Number(found.general),
    atFloor: found.at_floor === null ? null : Number(found.at_floor),
  };
}
