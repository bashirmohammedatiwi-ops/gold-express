/** صاحب الحساب ينشئ مفاتيح الربط ويبدّلها ويوقفها. المفتاح نفسه يظهر له مرة، ولا نحفظه */
import {
  DISCOUNT_PER_DAY,
  DISCOUNT_PER_SHIPMENT,
  isoDayOf,
  KEY_MODE_LABELS,
  KEY_POWER_LABELS,
  KEY_POWERS,
  KEY_WORKS,
  type KeyList,
  type KeyMode,
  type keyCreateBody,
  type keyReplaceBody,
  type MerchantKey,
  MOST_KEYS,
  type NewKey,
  OLD_KEY_HOURS,
} from "@dahab/shared";
import { and, asc, eq, isNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantKeys, merchantMembers, merchants, webhooks } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import { sha256 } from "../../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import { needsMessages } from "../../lib/messages.ts";
import { putStores } from "../merchant-team/member-plan.ts";
import { storesSeenBy } from "../merchant-team/member-sessions.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import { storesOfMembers } from "../merchant-team/places.ts";
import { endLinkOf } from "../partners/link-end.ts";
import { waitingAsks } from "../partners/partner-asks.ts";
import { newSecret } from "./key-auth.ts";
import { stateOfWebhook } from "./webhook-state.ts";

type KeyRow = typeof merchantKeys.$inferSelect;

export class KeysService {
  readonly #db: Db;
  readonly #codes: PhoneCodes;
  readonly #events: Pick<Events, "member">;

  constructor(db: Db, codes: PhoneCodes, events: Pick<Events, "member">) {
    this.#db = db;
    this.#codes = codes;
    this.#events = events;
  }

  list(member: Member): Promise<Omit<KeyList, "guideUrl">> {
    return this.#db.asMember(member, async (tx) => ({
      keys: await readKeys(tx, member.merchantId),
      asks: await waitingAsks(tx, member),
      canGoLive: this.#codes.from === "message",
    }));
  }

  async create(
    member: Member,
    { code, storeIds, powers, ...input }: z.output<typeof keyCreateBody>,
    meta: RequestMeta,
  ): Promise<NewKey> {
    await this.#checkCode(member, input.mode, code);
    const { merchantId } = member;
    return this.#change(member, async (tx) => {
      await assertRoom(tx, merchantId);
      await assertStores(tx, member, storeIds);
      await this.#spend(tx, member, input.mode, code);
      const { job, powers: fixed } = KEY_WORKS[input.work];
      const { id } = onlyRow(
        await tx
          .insert(merchantMembers)
          .values({
            ...{ merchantId, job, fullName: `مفتاح ${input.name}` },
            powers: [...new Set([...fixed, ...powers])],
            allStores: storeIds === null,
            // القاعدة نفسها تخفي عن التجريبي كل شحنة حقيقية: لا يرى إلا ما أنشأه، ولا ينشئ فيها
            onlyOwn: input.mode === "test",
            ...{ discountPerShipment: DISCOUNT_PER_SHIPMENT, discountPerDay: DISCOUNT_PER_DAY },
          })
          .returning({ id: merchantMembers.id }),
      );
      await putStores(tx, merchantId, id, [...new Set(storeIds ?? [])]);
      const secret = newSecret(input.mode);
      await tx
        .insert(merchantKeys)
        .values({ ...input, merchantId, memberId: id, ...printOf(secret) });
      const key = await findKey(tx, merchantId, id);
      await log(tx, meta, member, key, "key.created", { after: describe(key) });
      return { key, secret };
    });
  }

  /** مفتاح جديد بالعمل نفسه. القديم يعمل معه يوماً ثم ينتهي وحده، أو ينتهي الآن إذا عرفه غيره */
  async replace(
    member: Member,
    id: number,
    { code, isExposed }: z.output<typeof keyReplaceBody>,
    meta: RequestMeta,
  ): Promise<NewKey> {
    const { mode } = await this.#db.asMember(member, (tx) => findOwnKey(tx, member.merchantId, id));
    await this.#checkCode(member, mode, code);
    return this.#change(member, async (tx) => {
      const row = await lockKey(tx, member.merchantId, id);
      await this.#spend(tx, member, mode, code);
      const secret = newSecret(mode);
      await tx
        .update(merchantKeys)
        .set({
          ...printOf(secret),
          ...(isExposed
            ? NO_OLD_KEY
            : {
                oldHash: row.keyHash,
                oldEndsAt: new Date(Date.now() + OLD_KEY_HOURS * 3_600_000),
              }),
        })
        .where(eq(merchantKeys.memberId, id));
      const key = await findKey(tx, member.merchantId, id);
      await log(tx, meta, member, key, "key.replaced", { after: { isExposed } });
      return { key, secret };
    });
  }

  /** وضع الجديد مكانه، أو عرف أن غيره يعرف القديم، فلا ينتظر اليوم */
  endOld(member: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, async (tx) => {
      const key = await findKey(tx, member.merchantId, id);
      if (key.oldWorksUntil === null) return;
      await tx.update(merchantKeys).set(NO_OLD_KEY).where(eq(merchantKeys.memberId, id));
      await log(tx, meta, member, key, "key.old_ended");
    });
  }

  /** فوري ونهائي، والمفتاح الذي قبله معه */
  stop(member: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, async (tx) => {
      const key = await findKey(tx, member.merchantId, id);
      await endKey(tx, id, "team", member.id);
      await log(tx, meta, member, key, "key.stopped");
      await this.#events.member(tx, id);
    });
  }

  resume(member: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, async (tx) => {
      const key = await findKey(tx, member.merchantId, id);
      if (key.pausedAt === null) return;
      await tx
        .update(merchantKeys)
        .set({ pausedAt: null, trustedDay: isoDayOf(new Date()) })
        .where(eq(merchantKeys.memberId, id));
      await log(tx, meta, member, key, "key.resumed");
    });
  }

  /** تغييرات مفاتيح الحساب الواحد بالدور، فلا يتجاوز اثنان العدد معاً */
  #change<T>(member: Member, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#db.asMember(member, async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('merchant_keys'), ${member.merchantId})`,
      );
      return run(tx);
    });
  }

  /** الحقيقي يقرأ كل زبائن التاجر من أي مكان ولا تنهيه نهاية جلسة، فلا ينشئه هاتف مفتوح وحده */
  async #checkCode(member: Member, mode: KeyMode, code: string | undefined): Promise<void> {
    if (mode === "test") return;
    if (this.#codes.from !== "message") throw needsMessages("يُفتح المفتاح الحقيقي");
    if (code === undefined) {
      throw new AppError(409, "code_needed", "المفتاح الحقيقي يحتاج رمزاً يصل هاتفك الآن");
    }
    await this.#codes.assertRight(member.phone, "owner_action", code);
  }

  async #spend(tx: Tx, member: Member, mode: KeyMode, code: string | undefined): Promise<void> {
    if (mode === "live" && code) {
      await this.#codes.spend(tx, member.phone, "owner_action", code);
    }
  }
}

const NO_OLD_KEY = { oldHash: null, oldEndsAt: null } as const;
const printOf = (secret: string) => ({ keyHash: sha256(secret), tail: secret.slice(-4) });

const isWorking = (merchantId: number, more?: SQL) =>
  and(eq(merchantKeys.merchantId, merchantId), isNull(merchantMembers.stoppedAt), more);

/** ما يعمل منها. الموقوف يبقى في سجل الفريق */
export async function readKeys(tx: Tx, merchantId: number, only?: SQL): Promise<MerchantKey[]> {
  const rows = await tx
    .select({
      ...{ key: merchantKeys, member: merchantMembers, webhook: webhooks },
      takesMoney: sql<boolean>`${merchantKeys.partnerId} is not distinct from ${merchants.payeeId}`,
    })
    .from(merchantKeys)
    .innerJoin(merchantMembers, eq(merchantMembers.id, merchantKeys.memberId))
    .innerJoin(merchants, eq(merchants.id, merchantKeys.merchantId))
    .leftJoin(webhooks, eq(webhooks.keyId, merchantKeys.memberId))
    .where(isWorking(merchantId, only))
    .orderBy(asc(merchantKeys.memberId));
  const stores = await storesOfMembers(
    tx,
    rows.map(({ key }) => key.memberId),
  );
  return rows.map(({ key, member, webhook, takesMoney }) => ({
    id: key.memberId,
    ...{ name: key.name, mode: key.mode, work: key.work, tail: key.tail },
    isPartner: key.partnerId !== null,
    takesMoney: key.partnerId !== null && takesMoney,
    powers: KEY_POWERS.filter((power) => member.powers.includes(power)),
    stores: member.allStores ? null : (stores.get(key.memberId) ?? []),
    addresses: key.addresses,
    createdAt: key.createdAt.toISOString(),
    lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
    oldWorksUntil: key.oldEndsAt && key.oldEndsAt > new Date() ? key.oldEndsAt.toISOString() : null,
    pausedAt: key.pausedAt?.toISOString() ?? null,
    webhook: webhook && stateOfWebhook(webhook),
  }));
}

export async function findKey(tx: Tx, merchantId: number, id: number): Promise<MerchantKey> {
  const [key] = await readKeys(tx, merchantId, eq(merchantKeys.memberId, id));
  if (!key) throw notFound("المفتاح");
  return key;
}

/** لما يحتاج سر المفتاح أو عنوانه. وهما للشريك عنده */
export async function findOwnKey(tx: Tx, merchantId: number, id: number): Promise<MerchantKey> {
  const key = await findKey(tx, merchantId, id);
  if (key.isPartner) {
    throw new AppError(409, "partner_key", "هذا ربط شريك، وإعداداته في نظامه. تستطيع إيقافه");
  }
  return key;
}

async function lockKey(tx: Tx, merchantId: number, id: number): Promise<KeyRow> {
  await findKey(tx, merchantId, id);
  return onlyRow(
    await tx.select().from(merchantKeys).where(eq(merchantKeys.memberId, id)).for("update"),
  );
}

export async function endKey(
  tx: Tx,
  id: number,
  stopReason: "team" | "support",
  by: number | null,
): Promise<void> {
  await tx
    .update(merchantMembers)
    .set({ stoppedAt: new Date(), stopReason, stoppedBy: by })
    .where(eq(merchantMembers.id, id));
  await endLinkOf(tx, id);
}

async function assertRoom(tx: Tx, merchantId: number): Promise<void> {
  if ((await readKeys(tx, merchantId, isNull(merchantKeys.partnerId))).length >= MOST_KEYS) {
    throw new AppError(409, "too_many_keys", `عندك ${MOST_KEYS} مفاتيح تعمل. أوقف ما لا تحتاجه`);
  }
}

async function assertStores(tx: Tx, member: Member, storeIds: readonly number[] | null) {
  if (storeIds === null) return;
  const known = await storesSeenBy(tx, member);
  if (!storeIds.every((id) => known.some((store) => store.id === id))) {
    throw invalidField("storeIds", "المتجر غير موجود");
  }
}

const describe = (key: MerchantKey) => ({
  mode: KEY_MODE_LABELS[key.mode],
  work: KEY_WORKS[key.work].label,
  powers: key.powers.map((power) => KEY_POWER_LABELS[power]).join("، "),
  stores: key.stores?.map(({ name }) => name).join("، ") ?? "كل المتاجر",
  addresses: key.addresses.join("، "),
});

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  { id, name }: MerchantKey,
  action: "key.created" | "key.replaced" | "key.old_ended" | "key.stopped" | "key.resumed",
  what: Pick<AuditEvent, "after"> = {},
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id, label: name },
    ...what,
  });
