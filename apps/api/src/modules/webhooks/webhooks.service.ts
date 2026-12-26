/** أين تصل إشعارات كل مفتاح. يديرها صاحب الحساب، ويرى ما وصل وما لم يصل */
import { randomUUID } from "node:crypto";
import {
  type AuditAction,
  type DELIVERY_STATUSES,
  MEMBER_POWERS,
  type MerchantKey,
  memberCan,
  OLD_SIGNING_HOURS,
  type signingReplaceBody,
  type Webhook,
  type WebhookSecret,
} from "@dahab/shared";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Config } from "../../config.ts";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantMembers, webhookDeliveries, webhooks } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import { encryptSecret } from "../../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { MemberListener } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import { findKey, findOwnKey } from "../merchant-keys/keys.service.ts";
import { stateOfWebhook } from "../merchant-keys/webhook-state.ts";
import { urlProblem } from "./safe-post.ts";
import { newSigningSecret } from "./signing.ts";

type Row = typeof webhooks.$inferSelect;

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
    this.#checkUrl(url);
    return this.#db.asMember(member, async (tx) => {
      const key = await findOwnKey(tx, member.merchantId, keyId);
      const [moved] = await tx
        .update(webhooks)
        .set({ url, ...FRESH })
        .where(eq(webhooks.keyId, keyId))
        .returning();
      const secret = moved ? null : await this.#add(tx, keyId, url);
      await log(tx, meta, member, key, "webhook.saved", { url });
      return { secret };
    });
  }

  /**
   * النظام نفسه يسجل عنوانه بمفتاحه. لا يبدّل عنواناً موجوداً: من سرق المفتاح لا يحوّل الإشعارات إليه.
   * والعنوان نفسه يعود له سر جديد، لأن النظام الذي أُعيد ربطه فقد الأول
   */
  connect(member: Member, url: string, meta: RequestMeta): Promise<string> {
    this.#checkUrl(url);
    return this.#asKey(member, async (tx, key, row) => {
      if (row && row.url !== url) {
        throw new AppError(409, "webhook_in_use", "إشعارات هذا المفتاح تصل إلى عنوان آخر");
      }
      const secret = row ? newSigningSecret() : await this.#add(tx, key.id, url);
      if (row) {
        const renewed = { secret: this.#lock(secret), oldSecret: null, oldEndsAt: null };
        await save(tx, key.id, { ...renewed, ...FRESH });
      }
      await log(tx, meta, member, key, "webhook.saved", { url });
      return secret;
    });
  }

  /** لا يشتكي إذا كانت متوقفة */
  disconnect(member: Member, meta: RequestMeta): Promise<void> {
    return this.#asKey(member, async (tx, key, row) => {
      if (row) await removeRow(tx, meta, member, key, row);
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
    return this.#change(member, keyId, (tx, key, row) => removeRow(tx, meta, member, key, row));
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

  #checkUrl(url: string): void {
    const problem = urlProblem(url, this.#config.WEBHOOKS_LOCAL);
    if (problem) throw invalidField("url", problem);
  }

  async #add(tx: Tx, keyId: number, url: string): Promise<string> {
    const secret = newSigningSecret();
    const powers = await powersOf(tx, keyId);
    await tx.insert(webhooks).values({
      ...{ keyId, url, powers, secret: this.#lock(secret) },
      cursorXact: sql`pg_snapshot_xmin(pg_current_snapshot())`,
    });
    return secret;
  }

  /** المفتاح لا يرى إعدادات الربط، فيُفتح له صفه وحده */
  #asKey<T>(
    member: Member,
    run: (tx: Tx, key: MerchantKey, row: Row | undefined) => Promise<T>,
  ): Promise<T> {
    return this.#db.asMember(member, (tx) =>
      elevated(tx, async () => {
        const key = await findOwnKey(tx, member.merchantId, member.id);
        const mine = eq(webhooks.keyId, member.id);
        const [row] = await tx.select().from(webhooks).where(mine).for("update");
        return run(tx, key, row);
      }),
    );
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

async function removeRow(
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  key: MerchantKey,
  { url }: Row,
) {
  await tx.delete(webhooks).where(eq(webhooks.keyId, key.id));
  await log(tx, meta, member, key, "webhook.removed", { url });
}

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
