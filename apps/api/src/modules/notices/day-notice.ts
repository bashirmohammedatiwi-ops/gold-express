/** في آخر اليوم يعرف صاحب الحساب كم وصل من طلباته، ولو لم يفتح التطبيق */
import { isoDayOf } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { startOf } from "../../lib/today.ts";

/** بعدها لا يخرج مندوب إلا نادراً */
const EVENING = "21:00:00+03:00";

/** تعمل كل ربع ساعة، ومن أُخبر اليوم لا يُخبر ثانية. now للاختبار */
export async function tellTheDay(db: Db, now = new Date()): Promise<void> {
  const day = isoDayOf(now);
  if (now < new Date(`${day}T${EVENING}`)) return;
  await db.asSystem((tx) =>
    tx.execute(sql`
      insert into notices (member_id, merchant_id, kind, about, data)
      select m.id, m.merchant_id, 'day', ${day}, jsonb_build_object('arrived', done.arrived)
      from (
        select s.merchant_id, count(*)::integer as arrived from shipments s
        where s.status in ('delivered', 'partially_delivered')
          and s.status_changed_at >= ${startOf(day)}
        group by s.merchant_id
      ) done join merchant_members m on m.merchant_id = done.merchant_id
        and m.job = 'owner' and m.joined_at is not null and m.stopped_at is null
      where not exists (select 1 from notices n
        where n.member_id = m.id and n.kind = 'day' and n.about = ${day})`),
  );
}
