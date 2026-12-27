/** نتيجة اقتراحات كل نوع: متى يجوز أن يصير تلقائياً، ومتى يعود اقتراحاً */
import { REPLY_TRIAL, staysAutomatic, type TicketTopic } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { assistantSettings } from "../../db/schema/index.ts";
import { settingsOf } from "./budget.ts";

export interface Trial {
  topic: TicketTopic;
  agreed: number;
  total: number;
}

/** آخر مئة في كل نوع. ما أرسله المساعد وحده يُحسب خطأ إذا رد عليه صاحبه أو أعاد فتحه */
export async function trialsOf(tx: Tx): Promise<Trial[]> {
  const { rows } = await elevated(tx, () =>
    tx.execute<{ topic: TicketTopic; agreed: number; total: number }>(sql`
      select topic, count(*) filter (where is_agreed)::int as agreed, count(*)::int as total
      from (
        select r.topic, row_number() over (partition by r.topic order by r.judged_at desc) as place,
          r.verdict = 'sent' or (r.verdict = 'automatic' and not exists (
            select 1 from ticket_events e where e.ticket_id = r.ticket_id
              and e.kind in ('answer', 'reopen') and e.created_at > r.judged_at)) as is_agreed
        from ticket_readings r
        where r.verdict is not null and r.topic is not null
          and r.judged_at > now() - interval '180 days'
      ) judged
      where place <= ${REPLY_TRIAL.size}
      group by topic order by topic`),
  );
  return rows;
}

/** يُسأل قبل كل رد تلقائي. النوع الذي نزلت نسبته يعود اقتراحاً، ولا يعود تلقائياً إلا بقرار الإدارة */
export async function isAutomatic(tx: Tx, topic: TicketTopic): Promise<boolean> {
  const { automaticTopics } = await settingsOf(tx);
  if (!automaticTopics.includes(topic)) return false;
  const trial = (await trialsOf(tx)).find((one) => one.topic === topic);
  if (!trial || staysAutomatic(trial)) return true;
  await elevated(tx, () =>
    tx
      .update(assistantSettings)
      .set({ automaticTopics: automaticTopics.filter((one) => one !== topic) }),
  );
  return false;
}
