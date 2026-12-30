/** إعلان من مدير الفرع وصل تجاره أمس، وقرأه مدير المتجر ولم يقرأه صاحب الحساب. ورسائل الهاتف مطفأة كما في أول تشغيل */
import type { Client } from "pg";
import type { Config } from "../../config.ts";
import type { Db } from "../../db/client.ts";
import { AnnouncementsService } from "../../modules/messages/announcements.service.ts";
import { actorFrom, META } from "./actors.ts";
import type { DemoCompany } from "./company.ts";

export async function addMessageScene(
  db: Db,
  /** مالك الجداول: وقت التنبيه لا يغيّره التطبيق */
  owner: Client,
  config: Config,
  { people }: DemoCompany,
): Promise<void> {
  const service = new AnnouncementsService(db, config);
  const id = await service.prepare(
    actorFrom(people.najafManager),
    {
      ...{ regionId: null, branchId: null, audience: "all", merchantIds: [], byPhone: false },
      title: "الاستلام صباح الخميس",
      text: "يصلكم المندوب يوم الخميس من التاسعة بدل الحادية عشرة.\nجهّزوا طلباتكم قبلها، ومن يحتاج وقتاً آخر يطلب الاستلام من التطبيق.",
    },
    META,
  );
  await service.decide(actorFrom(people.admin), id, { approve: true, note: null }, META);
  await owner.query(
    `with yesterday as (
       select (date_trunc('day', now() at time zone 'Asia/Baghdad') - interval '13 hours')
         at time zone 'Asia/Baghdad' as at
     ), dated as (
       update announcements set prepared_at = at - interval '40 minutes', decided_at = at
       from yesterday where id = $1::bigint
     )
     update notices set at = yesterday.at,
       read_at = case when job <> 'owner' then yesterday.at + interval '2 hours' end
     from yesterday, merchant_members
     where merchant_members.id = member_id and kind = 'announcement' and about = $1::text`,
    [id],
  );
}
