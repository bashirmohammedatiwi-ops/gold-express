/** أجرة التاجر إلى كل منطقة، بدالة التسعير نفسها التي تُحسب بها شحنته */
import type { FeeSource } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, merchants } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import type { OpenArea } from "../areas/open-areas.ts";
import { senderOf } from "../shipments/new-shipment.ts";

export interface AreaFee extends OpenArea {
  isCenter: boolean;
  /** null: لا سعر لها بعد */
  fee: number | null;
  source: FeeSource | null;
  agreementId: number | null;
}

export async function feesOf(
  tx: Tx,
  { merchantId }: Member,
  storeId: number | null,
): Promise<AreaFee[]> {
  const sender = await senderOf(tx, sql`${merchants.id} = ${merchantId}`, { merchantId, storeId });
  const { rows } = await tx.execute<Omit<AreaFee, "fee"> & { fee: string | null }>(sql`
    select a.id, a.name, a.governorate, a.is_center as "isCenter",
      price.fee, price.source, price.agreement_id as "agreementId"
    from ${areas} a
    left join lateral price_for(
      ${merchantId}::int, ${storeId}::int, ${sender.priceListId}::int,
      ${sender.originBranchId}::int, a.id, now()) price on true
    where a.is_active and is_area_served(a.branch_id, a.governorate)
    order by a.governorate, a.name`);
  return rows.map(({ fee, ...area }) => ({ ...area, fee: fee === null ? null : Number(fee) }));
}
