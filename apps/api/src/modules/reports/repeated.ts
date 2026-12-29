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
import { and, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { shipmentFacts, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { cohort, factsInScope, touching, withRoom } from "./cohort.ts";

const { id, status, merchantId, storeId, recipientPhone, governorate, splitFromId } = shipmentFacts;

export const repeatedReport = (
  db: Db,
  actor: Actor,
  query: RepeatedReportQuery,
  size = REPORT_ROWS,
): Promise<RepeatedReport> =>
  db.asActor(actor, async (tx) => {
    await withRoom(tx);
    // ما أُلغي أُدخل بدله، والجزء الراجع من شحنته
    const wanted = and(
      factsInScope(actor),
      touching(query),
      sql`${status} <> 'cancelled'`,
      isNull(splitFromId),
    );
    const period = { basis: "created", from: query.from, to: query.to } as const;
    // أكثر من 95% من الزبائن لا يتكررون. نجد من تكرر برقم صغير بدل نص الهاتف، ثم نعدّه وحده
    const all = await cohort(tx, {
      ...{ ...period, where: wanted },
      columns: [id, merchantId, recipientPhone],
    });
    const { rows: again } = await tx.execute<{ one: string }>(
      sql`select min(${id}) as one from ${all}
        group by hashtextextended(${recipientPhone}, ${merchantId}) having count(*) > 1`,
    );
    const phones = await tx
      .selectDistinct({ phone: shipments.recipientPhone })
      .from(shipments)
      .where(sql`${shipments.id} = any (${sql.param(again.map(({ one }) => one))}::bigint[])`);
    const source = await cohort(tx, {
      ...period,
      columns: [id, status, merchantId, storeId, recipientPhone, governorate],
      where: and(
        wanted,
        // طرود طلب واحد ليست تكراراً. تُفحص هنا وحده، فالطلبات بين من تكرر قليلة
        sql`not exists (select 1 from ${shipments} parcel
          where parcel.id = ${id} and parcel.parcel_no > 1)`,
        sql`${recipientPhone} = any (${sql.param(phones.map(({ phone }) => phone))}::text[])`,
      ),
    });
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
        from ${source}
        group by ${merchantId}, ${storeId}, ${recipientPhone}, ${governorate}
        having count(*) > 1) as groups
      order by count desc, last desc limit ${size} offset ${(query.page - 1) * size}`);
    const known = rows.length
      ? await tx
          .select()
          .from(shipments)
          .where(
            inArray(
              shipments.id,
              rows.map(({ last }) => Number(last)),
            ),
          )
      : [];
    return {
      items: rows.flatMap(({ last, count, open }) => {
        const one = known.find((row) => row.id === Number(last));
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
