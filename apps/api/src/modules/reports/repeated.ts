/**
 * «الوصولات المكررة»: زبون له أكثر من شحنة من المتجر نفسه في محافظة واحدة.
 * رقم الوصل نفسه لا يتكرر في متجر، فالقاعدة ترفضه. ما يتكرر هو الزبون.
 */
import {
  maskPhone,
  REPORT_ROWS,
  type RepeatedReport,
  type RepeatedReportQuery,
} from "@dahab/shared";
import { and, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { repeatOrders, shipmentFacts, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { startOf } from "../../lib/today.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { factsInScope, touching, withRoom } from "./cohort.ts";
import { summedUntil } from "./entry-sums.ts";

const { id, status, merchantId, storeId, recipientPhone, governorate, splitFromId, createdAt } =
  shipmentFacts;

/**
 * من تكرر في هذه الأيام: كل شحنة والتي قبلها، فتكتمل المجموعة ولو كانت عشراً. أكثر من 95% من
 * الزبائن لا يتكررون، فلا تُقرأ شحنات الشهر كلها. وما لم يصل إليه الجمع بعد تُسأل كل واحدة منه.
 * ليس فيه جزء راجع من شحنة، ولا الطرد الثاني من طلب: ليسا طلباً آخر (previous_order).
 */
async function repeatedIn(tx: Tx, { from, to }: RepeatedReportQuery): Promise<SQL> {
  const { shipmentId, previousId, at, previousAt } = repeatOrders;
  const until = await summedUntil(tx, "repeat_orders");
  return sql`with pair as materialized (
      select ${shipmentId} as id, ${previousId} as before_id from ${repeatOrders}
      where ${and(...onDays(at, from, to))} and ${at} < ${until}
        and ${previousAt} >= ${startOf(from)}
      union all
      select fresh.id, before.id from (
        select ${id}, ${merchantId}, ${recipientPhone}, ${createdAt} from ${shipmentFacts}
        where ${and(...onDays(createdAt, from, to))} and ${createdAt} >= ${until}
          and ${splitFromId} is null
      ) fresh cross join lateral previous_order(
        fresh.recipient_phone, fresh.merchant_id, fresh.created_at, fresh.id) before
      where before.created_at >= ${startOf(from)}
        and not exists (select 1 from ${shipments} parcel
          where parcel.id = fresh.id and parcel.parcel_no > 1 offset 0)
    )
    select id from pair union select before_id from pair`;
}

export const repeatedReport = (
  db: Db,
  actor: Actor,
  query: RepeatedReportQuery,
  size = REPORT_ROWS,
): Promise<RepeatedReport> =>
  db.asActor(actor, async (tx) => {
    await withRoom(tx);
    const { rows } = await tx.execute<{
      last: string;
      count: number;
      open: number;
      rows: number;
      shipments: number;
    }>(sql`select last, count, open, (count(*) over ())::int as rows,
        (sum(count) over ())::int as shipments
      from (select max(${id}) as last, count(*)::int as count,
          (count(*) filter (where ${status} in
            ('new', 'picked_up', 'at_warehouse', 'in_transit', 'out_for_delivery')))::int as open
        from (${await repeatedIn(tx, query)}) again(id) cross join lateral (
          select * from ${shipmentFacts} where ${and(
            sql`${id} = again.id`,
            factsInScope(actor),
            touching(query),
            // ما أُلغي أُدخل بدله
            sql`${status} <> 'cancelled'`,
            ...onDays(createdAt, query.from, query.to),
            // شحنة شحنة برقمها: من تكرر قليل، والقاعدة تظنه كثيراً فتقرأ الشهر كله
          )} offset 0) as ${sql.identifier("shipment_facts")}
        group by ${merchantId}, ${storeId}, ${recipientPhone}, ${governorate}
        having count(*) > 1) as groups
      order by count desc, last desc limit ${size} offset ${(query.page - 1) * size}`);
    // في الملف عشرات الآلاف: رقم لكل منها في الاستعلام يتجاوز ما تقبله القاعدة
    const ids = sql.param(rows.map(({ last }) => last));
    const found = rows.length
      ? await tx.select().from(shipments).where(sql`${shipments.id} = any (${ids}::bigint[])`)
      : [];
    const known = new Map(found.map((row) => [row.id, row]));
    return {
      items: rows.flatMap(({ last, count, open }) => {
        const one = known.get(Number(last));
        if (!one) return [];
        const { number, merchantName, storeName, recipientName, createdAt } = one;
        return {
          ...{ number, merchantName, storeName, recipientName, count, open },
          phone: maskPhone(one.recipientPhone),
          governorate: one.governorate,
          lastAt: createdAt.toISOString(),
        };
      }),
      rows: rows[0]?.rows ?? 0,
      shipments: rows[0]?.shipments ?? 0,
    };
  });
