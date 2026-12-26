/** شهر من عمل خدمة الربط: توقف قصير قبل عشرة أيام، وإشعارات تأخرت قبل ثلاثة */
import { STATUS_DAYS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";

export const addLinkHistory = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    await tx.execute(sql`
      insert into link_minutes (at, requests, failed, slow, is_late)
      select at, 60, 0, 0, at between now() - interval '73 hours' and now() - interval '72 hours 40 minutes'
      from generate_series(
        date_trunc('minute', now()) - make_interval(days => ${STATUS_DAYS}),
        date_trunc('minute', now()), interval '1 minute') at
      where at not between now() - interval '10 days 12 minutes' and now() - interval '10 days'`);
  });
