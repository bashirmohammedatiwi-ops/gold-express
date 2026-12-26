/** رابط يستقبل طلبات نظام لا يعرف واجهتنا. يفتحه صاحب الحساب لأحد مفاتيحه، ويطابق حقوله مرة */
import {
  type AuditAction,
  type Intake,
  type intakeFieldsBody,
  type MerchantKey,
  memberCan,
  UPLOAD_FIELDS,
} from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../../db/client.ts";
import { keyIntakes } from "../../../db/schema/index.ts";
import { metaOf } from "../../../http/guards.ts";
import type { RequestMeta } from "../../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../../lib/audit.ts";
import { batchTurns } from "../../../lib/batch-turns.ts";
import { newToken, sha256 } from "../../../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../../../lib/errors.ts";
import type { Member } from "../../../lib/member.ts";
import type { KeyAuth } from "../../merchant-keys/key-auth.ts";
import { findKey, findOwnKey } from "../../merchant-keys/keys.service.ts";
import { loadWorker } from "../../merchant-team/places.ts";
import { openStores } from "../api-place.ts";
import { findIntake, viewIntake } from "./intake-view.ts";
import type { OrderTaker } from "./order-taker.ts";

export class IntakesService {
  readonly #db: Db;
  readonly #taker: OrderTaker;
  readonly #origin: string;

  constructor(db: Db, taker: OrderTaker, origin: string) {
    this.#db = db;
    this.#taker = taker;
    this.#origin = origin;
  }

  get(owner: Member, keyId: number): Promise<Intake | null> {
    return this.#db.asMember(owner, async (tx) => {
      await findKey(tx, owner.merchantId, keyId);
      return viewIntake(tx, keyId);
    });
  }

  /** رابط جديد. الذي قبله يتوقف فوراً، وتبقى مطابقة حقوله */
  async open(owner: Member, keyId: number, meta: RequestMeta): Promise<{ url: string }> {
    const token = newToken();
    const tokenHash = sha256(token);
    await this.#db.asMember(owner, async (tx) => {
      const { key, member } = await workerOf(tx, owner, keyId);
      if (!memberCan(member, "shipments.create")) {
        throw new AppError(409, "not_a_store_key", "هذا المفتاح لا ينشئ شحنات");
      }
      if ((await openStores(tx, member)).length > 1) {
        throw new AppError(409, "one_store_key", "أنشئ مفتاحاً لمتجر واحد، لتُعرف طلباته لمن هي");
      }
      await tx
        .insert(keyIntakes)
        .values({ keyId, tokenHash })
        .onConflictDoUpdate({ target: keyIntakes.keyId, set: { tokenHash } });
      await log(tx, meta, owner, key, "intake.opened");
    });
    return { url: `${this.#origin}/v1/in/${token}` };
  }

  /** بعد الحفظ تُنشأ شحنات ما وصل قبله */
  async save(
    owner: Member,
    keyId: number,
    { fields, inThousands }: z.output<typeof intakeFieldsBody>,
    request: FastifyRequest,
  ): Promise<Intake | null> {
    await this.#db.asMember(owner, async (tx) => {
      const key = await findKey(tx, owner.merchantId, keyId);
      const paths = Object.fromEntries(fields.map(({ field, path }) => [field, path]));
      await assertArrived(tx, keyId, Object.values(paths));
      const saved = await tx
        .update(keyIntakes)
        .set({ paths, inThousands })
        .where(eq(keyIntakes.keyId, keyId))
        .returning();
      if (saved.length === 0) throw notFound("الرابط");
      const after = fields.map(({ field, path }) => `${UPLOAD_FIELDS[field]}: ${path}`);
      await log(tx, metaOf(request), owner, key, "intake.matched", {
        fields: after.join("، "),
        inThousands,
      });
    });
    return this.retry(owner, keyId, request);
  }

  async retry(owner: Member, keyId: number, request: FastifyRequest): Promise<Intake | null> {
    const auth = await this.#db.asMember(owner, async (tx): Promise<KeyAuth> => {
      const { key, member } = await workerOf(tx, owner, keyId);
      if (key.pausedAt !== null) {
        throw new AppError(409, "key_paused", "المفتاح متوقف مؤقتاً. أعده إلى العمل أولاً");
      }
      return { mode: key.mode, keyId, accountId: owner.merchantId, member };
    });
    await batchTurns.run(owner.merchantId, () => this.#taker.takeWaiting(auth, request));
    return this.get(owner, keyId);
  }

  remove(owner: Member, keyId: number, meta: RequestMeta): Promise<void> {
    return this.#db.asMember(owner, async (tx) => {
      const key = await findKey(tx, owner.merchantId, keyId);
      const gone = await tx.delete(keyIntakes).where(eq(keyIntakes.keyId, keyId)).returning();
      if (gone.length > 0) await log(tx, meta, owner, key, "intake.removed");
    });
  }
}

/** ما اختاره من حقول وصلت. وما حفظه من قبل يبقى له ولو حُذفت طلباته */
async function assertArrived(tx: Tx, keyId: number, paths: readonly string[]): Promise<void> {
  const known = Object.values((await findIntake(tx, keyId))?.paths ?? {});
  const fresh = paths.filter((path) => !known.includes(path));
  const { rows } = await tx.execute<{ path: string }>(sql`
    select path from unnest(${sql.param(fresh)}::text[]) path
    where not exists (
      select 1 from intake_orders o where o.key_id = ${keyId} and jsonb_exists(o.sent, path))`);
  const [missing] = rows;
  if (missing) throw invalidField("fields", `لم يصل حقل باسم «${missing.path}»`);
}

async function workerOf(tx: Tx, owner: Member, keyId: number) {
  const key = await findOwnKey(tx, owner.merchantId, keyId);
  const member = await elevated(tx, () => loadWorker(tx, keyId));
  if (!member) throw notFound("المفتاح");
  return { key, member };
}

const log = (
  tx: Tx,
  meta: RequestMeta,
  owner: Member,
  { id, name }: MerchantKey,
  action: Extract<AuditAction, `intake.${string}`>,
  after?: AuditEvent["after"],
) =>
  writeAudit(tx, meta, {
    ...{ actor: null, member: owner, merchantId: owner.merchantId, branchId: owner.branchId },
    ...{ action, entity: { id, label: name }, after },
  });
