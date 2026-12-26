/**
 * يوزع ما حدث على عناوين التجار ويرسله.
 * إشعار فيه خطأ يُعاد وحده بفواصل تطول، ولا يؤخر غيره. وسيرفر لا يستقبل شيئاً يُسأل بإشعار واحد
 * كل مدة وما بقي ينتظر، ثم يتوقف إذا طال، فلا نطرق باباً مغلقاً بآلاف الإشعارات.
 */
import {
  API_EVENT_TYPES,
  API_EVENTS,
  OUTAGE_DAYS,
  OUTAGE_FAILURES,
  outageWaitMinutes,
  retryAfterMinutes,
} from "@dahab/shared";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Config } from "../../config.ts";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { apiEvents, merchantKeys, webhookDeliveries, webhooks } from "../../db/schema/index.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import { decryptSecret } from "../../lib/crypto.ts";
import { trainingInbox } from "../../lib/training-inbox.ts";
import { toApiEvent } from "./event-reader.ts";
import { type PostResult, safePost } from "./safe-post.ts";
import { signedHeaders } from "./signing.ts";

/** كم إشعاراً يصل العنوان الواحد معاً */
const AT_ONCE = 10;
/** كم عنواناً نرسل إليه معاً من هذا السيرفر */
const MOST_BUSY = 50;
/** كم عنواناً يقف في الدور. الباقي يُقرأ عندما ينتهي */
const MOST_WAITING = 1000;
/** من أخذها ولم يكتب نتيجتها خلال هذه المدة توقف سيرفره، فيأخذها غيره */
const LEASE = sql`interval '1 minute'`;
const DISTRIBUTE_AT_ONCE = 500;

type Webhook = typeof webhooks.$inferSelect;
interface Job {
  delivery: typeof webhookDeliveries.$inferSelect;
  event: typeof apiEvents.$inferSelect;
}
interface Done extends PostResult {
  job: Job;
  ms: number;
}

const WHO_SEES = API_EVENT_TYPES.flatMap((type) =>
  API_EVENTS[type].powers.map((power) => `${type} ${power}`),
);

type SenderConfig = Pick<Config, "SECRETS_KEYS" | "WEBHOOKS_LOCAL" | "TRAINING">;

export class WebhookSender {
  readonly #db: Db;
  readonly #config: SenderConfig;
  /** من له ما يُرسل، بالدور. دفعة لكل عنوان ثم يعود إلى آخره، فلا يحجز البطيء مكان غيره */
  readonly #queue: number[] = [];
  readonly #inHand = new Set<number>();
  readonly #lanes = new Set<Promise<void>>();

  constructor(db: Db, config: SenderConfig) {
    this.#db = db;
    this.#config = config;
  }

  /** لا ينتظر الإرسال، فلا يؤخر سيرفر بطيء إشعارات غيره */
  async tick(onError: (error: unknown) => void): Promise<void> {
    await distribute(this.#db);
    if (this.#queue.length === 0) {
      const due = await dueKeys(this.#db, [...this.#inHand]);
      this.#queue.push(...due.filter((id) => !this.#queue.includes(id) && !this.#inHand.has(id)));
    }
    const free = Math.min(MOST_BUSY - this.#lanes.size, this.#queue.length);
    for (let n = 0; n < free; n++) {
      const lane = this.#work(onError).finally(() => this.#lanes.delete(lane));
      this.#lanes.add(lane);
    }
  }

  /** ينتظر ما بدأ */
  async idle(): Promise<void> {
    await Promise.all(this.#lanes);
  }

  async #work(onError: (error: unknown) => void): Promise<void> {
    for (let keyId = this.#queue.shift(); keyId !== undefined; keyId = this.#queue.shift()) {
      this.#inHand.add(keyId);
      const mayHaveMore = await this.#sendBatch(keyId).catch((error) => {
        onError(error);
        return false;
      });
      this.#inHand.delete(keyId);
      if (mayHaveMore) this.#queue.push(keyId);
    }
  }

  async #sendBatch(keyId: number): Promise<boolean> {
    const taken = await take(this.#db, keyId);
    if (!taken) return false;
    const { webhook, jobs } = taken;
    const secrets = this.#secretsOf(webhook);
    const done = await Promise.all(jobs.map((job) => this.#send(webhook.url, secrets, job)));
    return this.#db.asSystem((tx) => record(tx, keyId, done));
  }

  async #send(url: string, secrets: string[], job: Job): Promise<Done> {
    const body = JSON.stringify(toApiEvent(job.event));
    const headers = signedHeaders({ id: `evt_${job.event.id}`, at: new Date(), body }, secrets);
    const start = performance.now();
    const result = await this.#post(url, body, headers);
    return { ...result, job, ms: Math.round(performance.now() - start) };
  }

  /** نظام تاجر حقيقي رُبط بالتدريب لا تصله شحنات وهمية. يراها المتدرب في رسائله */
  async #post(url: string, body: string, headers: Record<string, string>): Promise<PostResult> {
    if (!this.#config.TRAINING) {
      return safePost(url, body, headers, this.#config.WEBHOOKS_LOCAL);
    }
    await trainingInbox.send(url, body);
    return { error: null, httpStatus: 200 };
  }

  #secretsOf({ secret, oldSecret, oldEndsAt }: Webhook): string[] {
    const isOldKept = oldSecret !== null && oldEndsAt !== null && oldEndsAt > new Date();
    return [secret, ...(isOldKept ? [oldSecret] : [])].map((stored) =>
      decryptSecret(stored, this.#config.SECRETS_KEYS),
    );
  }
}

/** ما حدث بعد آخر توزيع لكل عنوان يعمل. سيرفر واحد يوزع في الوقت نفسه */
export const distribute = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const { rows } = await tx.execute<{ mine: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext('webhooks')) as mine`,
    );
    if (!onlyRow(rows).mine) return;
    await tx.execute(sql`
      with fresh as materialized (
        select w.key_id, e.id, e.xact, 
          coalesce(e.data ->> 'number', e.data ->> 'id') as subject, (
          e.mode = k.mode
          and exists (select 1 from unnest(w.powers) p
            where e.type || ' ' || p = any (${sql.param(WHO_SEES)}::text[]))
          and (m.all_stores or exists (
            select 1 from merchant_member_stores s
            where s.member_id = m.id and s.store_id = e.store_id))
        ) as is_for_it
        from webhooks w
        join merchant_keys k on k.member_id = w.key_id
        join merchant_members m on m.id = w.key_id and m.stopped_at is null
        cross join lateral (
          select n.* from event_sources(w.key_id) source
          cross join lateral (
            select e.* from api_events e
            where e.merchant_id = source.merchant_id
              and (e.xact, e.id) > (w.cursor_xact, w.cursor_id)
              and e.xact < pg_snapshot_xmin(pg_current_snapshot())
            order by e.xact, e.id limit ${DISTRIBUTE_AT_ONCE}
          ) n
          order by n.xact, n.id limit ${DISTRIBUTE_AT_ONCE}
        ) e
        where w.paused_at is null
      ), given as (
        insert into webhook_deliveries (key_id, event_id, subject)
        select key_id, id, subject from fresh where is_for_it order by xact, id
      ), latest as (
        select distinct on (key_id) key_id, xact, id from fresh order by key_id, xact desc, id desc
      )
      update webhooks w set cursor_xact = latest.xact, cursor_id = latest.id
      from latest where latest.key_id = w.key_id`);
  });

const CAN_SEND = sql`w.paused_at is null and (w.wait_until is null or w.wait_until <= now())`;

const dueKeys = (db: Db, busy: number[]): Promise<number[]> =>
  db.asSystem(async (tx) => {
    const { rows } = await tx.execute<{ key_id: number }>(sql`
      select w.key_id from webhooks w
      where ${CAN_SEND} and w.key_id <> all (${sql.param(busy)}::int[]) and exists (
        select 1 from webhook_deliveries d
        where d.key_id = w.key_id and d.status = 'waiting' and d.next_at <= now())
      order by w.last_ok_at nulls first limit ${MOST_WAITING}`);
    return rows.map(({ key_id }) => key_id);
  });

/**
 * null إذا لم يبق ما يُرسل الآن. ما بعد الأول من أحداث الشيء الواحد ينتظر حتى نجرّب إرسال الأول، فتصل
 * بترتيبها ما دام السيرفر يستقبل. materialized: بدونها قد تعيد القاعدة قراءة الدفعة، فتأخذ أكثر منها.
 * والبحث عن الأول بـ limit لا not exists، فلا تحوله القاعدة إلى قراءة كل ما ينتظر عندما تخطئ في عدده.
 */
const take = (db: Db, keyId: number): Promise<{ webhook: Webhook; jobs: Job[] } | null> =>
  db.asSystem(async (tx) => {
    const { rows } = await tx.execute<{ id: string }>(sql`
      with due as materialized (
        select d.id from webhook_deliveries d
        join webhooks w on w.key_id = d.key_id
        where d.key_id = ${keyId} and ${CAN_SEND} and d.status = 'waiting' and d.next_at <= now()
          and (select p.id from webhook_deliveries p
            where p.key_id = d.key_id and p.subject = d.subject and p.status = 'waiting'
              and p.error is null and p.id < d.id
            order by p.id limit 1) is null
        order by d.next_at, d.id
        limit (select case when failures >= ${OUTAGE_FAILURES} then 1 else ${AT_ONCE} end
          from webhooks where key_id = ${keyId})
        for update of d skip locked)
      update webhook_deliveries set next_at = now() + ${LEASE}
      where id in (select id from due) returning id`);
    if (rows.length === 0) return null;
    const webhook = onlyRow(await tx.select().from(webhooks).where(eq(webhooks.keyId, keyId)));
    const jobs = await tx
      .select({ delivery: webhookDeliveries, event: apiEvents })
      .from(webhookDeliveries)
      .innerJoin(apiEvents, eq(apiEvents.id, webhookDeliveries.eventId))
      .where(
        inArray(
          webhookDeliveries.id,
          rows.map(({ id }) => Number(id)),
        ),
      );
    return { webhook, jobs };
  });

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

/** يعيد true إذا كان السيرفر يستقبل */
async function record(tx: Tx, keyId: number, done: readonly Done[]): Promise<boolean> {
  const [webhook] = await tx.select().from(webhooks).where(eq(webhooks.keyId, keyId)).for("update");
  // حُذف العنوان أثناء الإرسال، وحُذف معه ما كان ينتظر
  if (!webhook) return false;
  const isUp = done.some(({ error }) => error === null);
  const failures = isUp ? 0 : webhook.failures + done.length;
  const isOut = failures >= OUTAGE_FAILURES;
  for (const { job, error, httpStatus, ms } of done) {
    const { delivery } = job;
    const attempts = delivery.attempts + (error !== null && isOut ? 0 : 1);
    const wait = isOut ? 0 : retryAfterMinutes(attempts);
    await tx
      .update(webhookDeliveries)
      .set({
        ...{ attempts, error, httpStatus, ms },
        ...(error === null
          ? { status: "sent", sentAt: new Date() }
          : wait === null
            ? { status: "failed" }
            : { nextAt: inMinutes(wait) }),
      })
      .where(and(eq(webhookDeliveries.id, delivery.id), eq(webhookDeliveries.status, "waiting")));
  }
  if (isUp) {
    await tx
      .update(webhooks)
      .set({ failures: 0, failingSince: null, waitUntil: null, lastOkAt: new Date() })
      .where(eq(webhooks.keyId, keyId));
    return true;
  }
  const failingSince = webhook.failingSince ?? new Date();
  const isTooLong = isOut && Date.now() - failingSince.getTime() > OUTAGE_DAYS * 86_400_000;
  const wait = outageWaitMinutes(failures);
  await tx
    .update(webhooks)
    .set({
      ...{ failures, failingSince },
      waitUntil: wait === null ? null : inMinutes(wait),
      ...(isTooLong && { pausedAt: new Date() }),
    })
    .where(eq(webhooks.keyId, keyId));
  if (isTooLong) await logPause(tx, webhook);
  return false;
}

async function logPause(tx: Tx, { keyId, url }: Webhook): Promise<void> {
  const key = onlyRow(
    await tx
      .select({ merchantId: merchantKeys.merchantId, name: merchantKeys.name })
      .from(merchantKeys)
      .where(eq(merchantKeys.memberId, keyId)),
  );
  await writeAudit(tx, NO_REQUEST, {
    ...{ actor: null, merchantId: key.merchantId, action: "webhook.paused" },
    entity: { id: keyId, label: key.name },
    after: { url, reason: `لم يستقبل شيئاً منذ ${OUTAGE_DAYS} أيام` },
  });
}
