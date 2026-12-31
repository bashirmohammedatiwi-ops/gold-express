import { gt, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../db/client.ts";

/*
 * تأخر الجواب فضغط مرة ثانية. ما كتبه الشخص نفسه قبل لحظة بكل حقوله، وما زال كما هو، هو الشيء نفسه
 * لا ثانٍ مثله. من يريد اثنين متشابهين فعلاً يكتب الثاني بعد دقيقة، أو يغيّر فيه شيئاً يفرّقه.
 */

/** الضغطتان معاً تنتظر إحداهما الأخرى، فتجد الثانية ما كتبته الأولى */
export const holdSender = (tx: Tx, personId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('sent_twice'), hashtext(${personId}))`);

export const isJustSent = (createdAt: PgColumn): SQL =>
  gt(createdAt, sql`now() - interval '1 minute'`);

/** مثل eq، ويساوي بين فارغين */
export const same = (column: PgColumn, value: unknown): SQL =>
  sql`${column} is not distinct from ${value}`;
