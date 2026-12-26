/**
 * يعدّ أجوبة واجهة الربط في الذاكرة، ويكتب مجموع كل دقيقة. ويكتب الدقيقة الهادئة أيضاً،
 * فالدقيقة الغائبة تعني أننا كنا متوقفين. أكثر من سيرفر يجمعون في الصف نفسه.
 */
import { EVERYONE, SLOW_AFTER_MS } from "@dahab/shared";
import { lt, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../../db/client.ts";
import { linkMinutes } from "../../../db/schema/index.ts";

const MINUTE = 60_000;
/** أطول مما تعرضه الصفحة بيوم */
const KEPT_DAYS = 31;

type Counts = Pick<
  typeof linkMinutes.$inferSelect,
  "requests" | "failed" | "failedFor" | "slow" | "slowFor"
>;
const none = (): Counts => ({ requests: 0, failed: 0, failedFor: [], slow: 0, slowFor: [] });
/** حسابان يكفيان لنعرف أن العطل ليس عند أحدهما، وأقدمهما EVERYONE إن وُجد */
const ACCOUNTS = 2;
const withOne = (accounts: readonly number[], one: number): number[] =>
  [...new Set([...accounts, one])].sort((a, b) => a - b).slice(0, ACCOUNTS);

interface Answer {
  /** null لمن لا مفتاح له */
  accountId: number | null;
  status: number;
  /** من اكتمال وصول الطلب إلى جاهزية جوابه */
  ms: number;
}
const minuteOf = (at: number) => at - (at % MINUTE);

export class LinkCounter {
  readonly #db: Db;
  readonly #minutes = new Map<number, Counts>();

  constructor(db: Db) {
    this.#db = db;
  }

  /** من لا مفتاح له لا يدخل العدد، فلا يغيّر غريب حال الخدمة. وفشلنا قبل قراءة المفتاح يدخل */
  add({ accountId, status, ms }: Answer): void {
    const isFailed = status >= 500;
    if (accountId === null && !isFailed) return;
    const minute = minuteOf(Date.now());
    const counts = this.#minutes.get(minute) ?? none();
    this.#minutes.set(minute, counts);
    const account = accountId ?? EVERYONE;
    counts.requests += 1;
    if (isFailed) {
      counts.failed += 1;
      counts.failedFor = withOne(counts.failedFor, account);
    }
    if (ms > SLOW_AFTER_MS) {
      counts.slow += 1;
      counts.slowFor = withOne(counts.slowFor, account);
    }
  }

  /** ما لم يُكتب لانقطاع القاعدة يبقى حتى تعود */
  async write(now = Date.now()): Promise<void> {
    const ended = minuteOf(now) - MINUTE;
    const counted = [...this.#minutes].filter(([minute]) => minute <= ended);
    const rows = new Map<number, Counts>([[ended, none()], ...counted]);
    await this.#db.asSystem(async (tx) => {
      const isLate = await isSendingLate(tx);
      await tx
        .insert(linkMinutes)
        .values(
          [...rows].map(([minute, counts]) => ({
            ...{ at: new Date(minute), ...counts },
            isLate: isLate && minute === ended,
          })),
        )
        .onConflictDoUpdate({
          target: linkMinutes.at,
          set: {
            requests: sql`${linkMinutes.requests} + excluded.requests`,
            failed: sql`${linkMinutes.failed} + excluded.failed`,
            failedFor: joined(linkMinutes.failedFor, sql`excluded.failed_for`),
            slow: sql`${linkMinutes.slow} + excluded.slow`,
            slowFor: joined(linkMinutes.slowFor, sql`excluded.slow_for`),
            isLate: sql`${linkMinutes.isLate} or excluded.is_late`,
          },
        });
    });
    for (const [minute] of counted) this.#minutes.delete(minute);
  }
}

const joined = (kept: typeof linkMinutes.failedFor, added: SQL) =>
  sql`array(select distinct unnest(${kept} || ${added}) order by 1 limit ${ACCOUNTS})`;

/**
 * عنوانان سليمان لحسابين لهما ما لم نرسله منذ أكثر من دقيقة، ولم يصلهما منا شيء خلالها. من لا يستقبل أو يستقبل
 * ببطء عطله عنده، فلا يدخل. وما حدث ولم يوزع على العناوين يدخل.
 */
async function isSendingLate(tx: Tx): Promise<boolean> {
  const { rows } = await tx.execute(sql`
    select distinct m.merchant_id from webhooks w
    join merchant_members m on m.id = w.key_id and m.stopped_at is null
    where w.paused_at is null and w.wait_until is null and w.failures = 0
      and coalesce(w.last_ok_at, '-infinity') < now() - interval '1 minute'
      and (
        exists (
          select 1 from webhook_deliveries d
          where d.key_id = w.key_id and d.status = 'waiting' and d.attempts = 0
            and d.next_at < now() - interval '1 minute')
        or exists (
          select 1 from event_sources(w.key_id) source
          cross join lateral (
            select e.created_at from api_events e
            where e.merchant_id = source.merchant_id
              and (e.xact, e.id) > (w.cursor_xact, w.cursor_id)
            order by e.xact, e.id limit 1) e
          where e.created_at < now() - interval '1 minute'))
    limit ${ACCOUNTS}`);
  return rows.length === ACCOUNTS;
}

export const deleteOldMinutes = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const before = new Date(Date.now() - KEPT_DAYS * 86_400_000);
    await tx.delete(linkMinutes).where(lt(linkMinutes.at, before));
  });
