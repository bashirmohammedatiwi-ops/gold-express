/** أجرة التاجر إلى كل منطقة، بدالة التسعير نفسها التي تُحسب بها شحنته */
import { sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { areas, merchants } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import type { OpenArea } from "../areas/open-areas.ts";
import { senderOf } from "../shipments/new-shipment.ts";

export async function feesOf(
  tx: Tx,
  { merchantId }: Member,
  storeId: number | null,
): Promise<(OpenArea & { fee: number | null })[]> {
  const sender = await senderOf(tx, sql`${merchants.id} = ${merchantId}`, { merchantId, storeId });
  const { rows } = await tx.execute<OpenArea & { fee: string | null }>(sql`
    select a.id, a.name, a.governorate, price.fee
    from ${areas} a
    left join lateral price_for(
      ${merchantId}::int, ${storeId}::int, ${sender.priceListId}::int,
      ${sender.originBranchId}::int, a.id, now()) price on true
    where a.is_active and (select d.is_open from branch_directory d where d.id = a.branch_id)
    order by a.governorate, a.name`);
  return rows.map(({ fee, ...area }) => ({ ...area, fee: fee === null ? null : Number(fee) }));
}
