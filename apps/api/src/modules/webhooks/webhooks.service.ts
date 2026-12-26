/** أين تصل إشعارات كل مفتاح. يديرها صاحب الحساب، ويرى ما وصل وما لم يصل */
import { randomUUID } from "node:crypto";
import {
  type AuditAction,
  type DELIVERY_STATUSES,
  type KeyLog,
  MEMBER_POWERS,
  type MerchantKey,
  memberCan,
  OLD_SIGNING_HOURS,
  type signingReplaceBody,
  type Webhook,
  type WebhookSecret,
} from "@dahab/shared";
import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Config } from "../../config.ts";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  apiEvents,
  apiRequests,
  merchantMembers,
  webhookDeliveries,
  webhooks,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import { encryptSecret } from "../../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { MemberListener } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import { findKey } from "../merchant-keys/keys.service.ts";
import { stateOfWebhook } from "../merchant-keys/webhook-state.ts";
import { urlProblem } from "./safe-post.ts";
import { newSigningSecret } from "./signing.ts";

type Row = typeof webhooks.$inferSelect;
const LOG_LINES = 50;

export class WebhooksService {
  readonly #db: Db;
  readonly #config: Pick<Config, "SECRETS_KEYS" | "WEBHOOKS_LOCAL">;

  constructor(db: Db, config: Pick<Config, "SECRETS_KEYS" | "WEBHOOKS_LOCAL">) {
    this.#db = db;
    this.#config = config;
  }

  get(member: Member, keyId: number): Promise<Webhook | null> {
    return this.#db.asMember(member, async (tx) => {
      await findKey(tx, member.merchantId, keyId);
      const [row] = await tx.select().from(webhooks).where(eq(webhooks.keyId, keyId));
      return row ? toWebhook(tx, row) : null;
    });
  }

  /** عنوان جديد يبدأ من الآن. وتبديل عنوان موجود يُبقي سره وما ينتظر، فينتقلان معه */
  async put(member: Member, keyId: number, url: string, meta: RequestMeta): Promise<WebhookSecret> {
    const problem = urlProblem(url, this.#config.WEBHOOKS_LOCAL);
    if (problem) throw invalidField("url", problem);
    return this.#db.asMember(member, async (tx) => {
      const key = await findKey(tx, member.merchantId, keyId);
      const [moved] = await tx
        .update(webhooks)
        .set({ url, ...FRESH })
        .where(eq(webhooks.keyId, keyId))
        .returning();
      const secret = moved ? null : newSigningSecret();
      if (secret !== null) {
        const powers = await powersOf(tx, keyId);
        await tx.insert(webhooks).values({
          ...{ keyId, url, powers, secret: this.#lock(secret) },
          cursorXact: sql`pg_snapshot_xmin(pg_current_snapshot())`,
        });
      }
      await log(tx, meta, member, key, "webhook.saved", { url });
      return { secret };
    });
  }

  replaceSecret(
    member: Member,
    keyId: number,
    { isExposed }: z.output<typeof signingReplaceBody>,
    meta: RequestMeta,
  ): Promise<WebhookSecret> {
    return this.#change(member, keyId, async (tx, key, row) => {
      const secret = newSigningSecret();
      await save(tx, keyId, {
        secret: this.#lock(secret),
        ...(isExposed
          ? { oldSecret: null, oldEndsAt: null }
          : {
              oldSecret: row.secret,
              oldEndsAt: new Date(Date.now() + OLD_SIGNING_HOURS * 3_600_000),
            }),
      });
      await log(tx, meta, member, key, "webhook.secret_replaced", { isExposed });
      return { secret };
    });
  }

  remove(member: Member, keyId: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, keyId, async (tx, key, { url }) => {
      await tx.delete(webhooks).where(eq(webhooks.keyId, keyId));
      await log(tx, meta, member, key, "webhook.removed", { url });
    });
  }

  /** أصلح سيرفره: يُرسل إليه الآن كل ما فاته، وما انتهت محاولاته أيضاً */
  resume(member: Member, keyId: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, keyId, async (tx, key) => {
      await save(tx, keyId, FRESH);
      await retry(tx, eq(webhookDeliveries.keyId, keyId));
      await log(tx, meta, member, key, "webhook.resumed");
    });
  }

  resend(member: Member, keyId: number, id: number): Promise<void> {
    return this.#change(member, keyId, async (tx) => {
      const isIt = and(eq(webhookDeliveries.id, id), eq(webhookDeliveries.keyId, keyId));
      if ((await retry(tx, isIt, ["sent", "failed", "waiting"])) === 0) throw notFound("الإشعار");
    });
  }

  /** حدث لا معنى له، ليرى أن العنوان يستقبل وأن التوقيع يطابق */
  ping(member: Member, keyId: number): Promise<void> {
    return this.#change(member, keyId, async (tx, key) => {
      await elevated(tx, async () => {
        const { rows } = await tx.execute<{ id: string }>(sql`
          insert into api_events (merchant_id, mode, type, data)
          values (${member.merchantId}, ${key.mode}, 'ping', ${JSON.stringify({ try: randomUUID() })})
          returning id`);
        await tx.insert(webhookDeliveries).values({ keyId, eventId: Number(onlyRow(rows).id) });
      });
    });
  }

  log(member: Member, keyId: number): Promise<KeyLog> {
    return this.#db.asMember(member, async (tx) => {
      await findKey(tx, member.merchantId, keyId);
      const requests = await tx
        .select()
        .from(apiRequests)
        .where(eq(apiRequests.keyId, keyId))
        .orderBy(desc(apiRequests.id))
        .limit(LOG_LINES);
      const deliveries = await tx
        .select({
          row: webhookDeliveries,
          type: apiEvents.type,
          at: apiEvents.at,
          data: apiEvents.data,
        })
        .from(webhookDeliveries)
        .innerJoin(apiEvents, eq(apiEvents.id, webhookDeliveries.eventId))
        .where(eq(webhookDeliveries.keyId, keyId))
        .orderBy(desc(webhookDeliveries.id))
        .limit(LOG_LINES);
      return {
        requests: requests.map(({ id, at, method, path, status, code, note, ms }) => ({
          ...{ id, at: at.toISOString(), method, path, status, code, note, ms },
        })),
        deliveries: deliveries.map(({ row, type, at, data }) => ({
          ...{ id: row.id, at: at.toISOString(), type, status: row.status },
          ...{ attempts: row.attempts, error: row.error, httpStatus: row.httpStatus, ms: row.ms },
          number: typeof data.number === "string" ? data.number : null,
          nextAt: row.status === "waiting" ? row.nextAt.toISOString() : null,
        })),
      };
    });
  }

  #lock(secret: string): string {
    return encryptSecret(secret, this.#config.SECRETS_KEYS[0]);
  }

  #change<T>(
    member: Member,
    keyId: number,
    run: (tx: Tx, key: MerchantKey, row: Row) => Promise<T>,
  ): Promise<T> {
    return this.#db.asMember(member, async (tx) => {
      const key = await findKey(tx, member.merchantId, keyId);
      const [row] = await tx.select().from(webhooks).where(eq(webhooks.keyId, keyId));
      if (!row) throw new AppError(409, "no_webhook", "اكتب عنوان الإشعارات أولاً");
      return run(tx, key, row);
    });
  }
}

/** يُعامل كأنه لم يتعطل */
const FRESH = { failures: 0, failingSince: null, waitUntil: null, pausedAt: null } as const;

const save = (tx: Tx, keyId: number, values: Partial<Row>) =>
  tx.update(webhooks).set(values).where(eq(webhooks.keyId, keyId));

/** تُرسل الآن من جديد، ولها كل محاولاتها. يعيد عددها */
const retry = (
  tx: Tx,
  which: SQL | undefined,
  statuses: (typeof DELIVERY_STATUSES)[number][] = ["waiting", "failed"],
): Promise<number> =>
  elevated(tx, async () => {
    const { rowCount } = await tx
      .update(webhookDeliveries)
      .set({ status: "waiting", attempts: 0, nextAt: new Date() })
      .where(and(which, inArray(webhookDeliveries.status, statuses)));
    return rowCount ?? 0;
  });

async function powersOf(tx: Tx, keyId: number) {
  const key = onlyRow(
    await tx
      .select({ job: merchantMembers.job, powers: merchantMembers.powers })
      .from(merchantMembers)
      .where(eq(merchantMembers.id, keyId)),
  );
  return MEMBER_POWERS.filter((power) => memberCan(key, power));
}

async function toWebhook(tx: Tx, row: Row): Promise<Webhook> {
  const waiting = await tx.$count(
    webhookDeliveries,
    and(eq(webhookDeliveries.keyId, row.keyId), eq(webhookDeliveries.status, "waiting")),
  );
  return {
    ...{ url: row.url, state: stateOfWebhook(row), waiting },
    lastOkAt: row.lastOkAt?.toISOString() ?? null,
    failingSince: row.failingSince?.toISOString() ?? null,
    oldSecretUntil:
      row.oldEndsAt && row.oldEndsAt > new Date() ? row.oldEndsAt.toISOString() : null,
  };
}

/** مفتاح أُوقف لا يُخبر بشيء بعدها، ولا يبقى سره عندنا */
export const forgetStopped: MemberListener = (tx, memberId) =>
  elevated(tx, async () => {
    await tx.delete(webhooks).where(
      and(
        eq(webhooks.keyId, memberId),
        sql`exists (select 1 from merchant_members m
          where m.id = ${memberId} and m.stopped_at is not null)`,
      ),
    );
  });

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  { id, name }: MerchantKey,
  action: Extract<AuditAction, `webhook.${string}`>,
  after?: AuditEvent["after"],
) =>
  writeAudit(tx, meta, {
    ...{ actor: null, member, merchantId: member.merchantId, branchId: member.branchId },
    ...{ action, entity: { id, label: name } },
    ...(after && { after }),
  });
