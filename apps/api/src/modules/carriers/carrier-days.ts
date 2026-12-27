/** مجاميع ما انتهى عند الشركات، يوماً يوماً: منها نختار الأنجح، ومنها أداؤها في ملفها */
import { addDays, isoDayOf } from "@dahab/shared";
import { and, eq, gte, max, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierDays, carriers } from "../../db/schema/index.ts";
import { inTurn } from "../../lib/in-turn.ts";

export const CARRIER_HISTORY_DAYS = 90;
/** يُعاد جمعها كل مرة، ففيها يُصحح التسليم ويصل المتأخر */
const RECOUNTED_DAYS = 3;

/** أول مرة كل تاريخها، ثم من آخر يوم جُمع. فإن توقفت المهمة أياماً تلحق ما فاتها */
export async function countCarrierDays(db: Db): Promise<void> {
  const all = await db.asSystem((tx) => tx.select({ id: carriers.merchantId }).from(carriers));
  await inTurn(all, ({ id }) => db.asSystem((tx) => countDaysOf(tx, id)));
}

export async function countDaysOf(tx: Tx, carrierId: number): Promise<void> {
  await elevated(tx, async () => {
    const isIts = eq(carrierDays.carrierId, carrierId);
    // سيرفران معاً: الثاني ينتظر الأول ثم يكتب الأرقام نفسها
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('carrier_days'), ${carrierId})`);
    const { last } = onlyRow(
      await tx
        .select({ last: max(carrierDays.day) })
        .from(carrierDays)
        .where(isIts),
    );
    const from = last
      ? addDays(last, -RECOUNTED_DAYS)
      : addDays(isoDayOf(new Date()), -CARRIER_HISTORY_DAYS);
    await tx.delete(carrierDays).where(and(isIts, gte(carrierDays.day, from)));
    await tx.execute(sql`
      insert into carrier_days (carrier_id, day, governorate, finished, delivered, deliver_hours)
      select p.carrier_id, (p.ended_at at time zone 'Asia/Baghdad')::date, s.governorate, count(*),
        count(*) filter (where s.status = 'delivered'),
        coalesce(round(sum(extract(epoch from p.ended_at - p.confirmed_at) / 3600)
          filter (where s.status = 'delivered')), 0)
      from carrier_parcels p join shipments s on s.id = p.shipment_id
      where p.carrier_id = ${carrierId} and p.status = 'ended' and s.split_from_id is null
        and p.ended_at >= ${from}::date::timestamp at time zone 'Asia/Baghdad'
      group by 1, 2, 3`);
  });
}
