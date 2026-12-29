/** يحذف ملف الصورة بعد مدتها، وتبقى بصمتها وبياناتها. ما له طلب أو قضية مفتوحة لا يُمس */
import { PHOTO_LIMITS } from "@dahab/shared";
import { inArray, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { photos } from "../../db/schema/index.ts";
import type { FileStore } from "../../lib/file-store.ts";

const BATCH = 500;
const { unusedDays, ticketDays, caseDays, shipmentDays } = PHOTO_LIMITS;

type Old = { id: number; stored_as: string; small_as: string };

export async function removeOldPhotos(db: Db, store: FileStore): Promise<void> {
  let found: Old[];
  do {
    found = await db.asSystem(async (tx) => (await tx.execute<Old>(OLD)).rows);
    // الملف أولاً: إذا توقف السيرفر هنا أعادت الدورة القادمة الحذف نفسه
    for (const { stored_as, small_as } of found) {
      await store.remove(stored_as);
      await store.remove(small_as);
    }
    const ids = found.map(({ id }) => id);
    await db.asSystem((tx) =>
      tx.update(photos).set({ removedAt: new Date() }).where(inArray(photos.id, ids)),
    );
  } while (found.length === BATCH);
}

/** ما لم يُربط يُعرف في أيامه الأولى. وما رُبط يبقى نصف سنة على الأقل، فلا يُسأل عنه كل ساعة قبلها */
const LOOKED_AT_DAYS = 10;
const LEAST_DAYS = Math.min(ticketDays, caseDays, shipmentDays);
/** يوم زيادة على المدة، فلا تُحذف صورة وهي تُربط الآن */
const OLD = sql`
  select p.id, p.stored_as, p.small_as from photos p
  where p.removed_at is null
    and p.created_at < now() - make_interval(days => ${unusedDays} + 1)
    and (p.created_at > now() - make_interval(days => ${LOOKED_AT_DAYS})
      or p.created_at < now() - make_interval(days => ${LEAST_DAYS}))
    and not exists (
      select 1 from photo_links l
      left join tickets t on t.id = l.ticket_id
      left join cases c on c.id = l.case_id
      where l.photo_id = p.id and (
        coalesce(t.closed_at, c.closed_at) is null
        or t.closed_at > now() - make_interval(days => ${ticketDays})
        or c.closed_at > now() - make_interval(days => ${caseDays})))
    -- من الصورة إلى شحنتها. بالعكس تمر القاعدة على الشحنات كلها مع كل صورة
    and not exists (
      select 1 from (
        select shipment_id from shipment_photos where photo_id = p.id
        union all select shipment_id from parcel_photos where photo_id = p.id) its
      join shipments s on s.id = its.shipment_id
      where (
        s.status not in ('delivered', 'partially_delivered', 'returned', 'lost', 'cancelled')
        or s.status_changed_at > now() - make_interval(days => ${shipmentDays})
        or exists (
          select 1 from cases k where k.shipment_id = s.id and (
            k.closed_at is null or k.closed_at > now() - make_interval(days => ${caseDays})))))
    -- ورقة وقّعها التاجر في الفرع دليل على ماله، فتبقى
    and not exists (select 1 from opening_papers o where o.photo_id = p.id)
    and not exists (select 1 from merchant_activations a where a.photo_id = p.id)
    -- دليل على بيع بضاعة الشركة أو إتلافها
    and not exists (select 1 from goods_photos g where g.photo_id = p.id)
  limit ${BATCH}`;
