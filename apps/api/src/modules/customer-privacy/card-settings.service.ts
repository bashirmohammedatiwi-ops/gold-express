/** حدود بطاقة الزبون للشركة كلها، وحالها عند كل تاجر */
import {
  CARD_LIMIT_CODES,
  CARD_LIMITS,
  type CustomerCardSettings,
  type MerchantCard,
  type merchantCardBody,
} from "@dahab/shared";
import { and, eq, gt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  customerCardSettings,
  customerLookups,
  merchantCards,
  merchants,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import { isStoppedFor } from "../customers/card-rules.ts";
import { readLimits } from "../customers/lookup-limits.ts";

const NOBODY = { actorId: null, memberId: null };
const describe = (settings: CustomerCardSettings) => ({
  "عناوين زبائن التجار الآخرين": settings.sharesAddresses,
  "الدرجة من كل التجار": settings.sharesScores,
  ...Object.fromEntries(CARD_LIMIT_CODES.map((code) => [CARD_LIMITS[code], settings[code]])),
});

export class CardSettingsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor): Promise<CustomerCardSettings> {
    return this.#db.asActor(actor, async (tx) => {
      const { id: _, ...settings } = onlyRow(await tx.select().from(customerCardSettings));
      return settings;
    });
  }

  set(actor: Actor, settings: CustomerCardSettings, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const before = onlyRow(await tx.select().from(customerCardSettings).for("update"));
      const changed = changes(describe(before), describe(settings));
      if (!changed) return;
      await tx.update(customerCardSettings).set(settings);
      await writeAudit(tx, meta, { actor, action: "customer.settings_changed", ...changed });
    });
  }

  merchant(actor: Actor, merchantId: number): Promise<MerchantCard> {
    return this.#db.asActor(actor, async (tx) => {
      await merchantName(tx, actor, merchantId);
      const month = and(
        eq(customerLookups.merchantId, merchantId),
        gt(customerLookups.at, sql`now() - interval '30 days'`),
      );
      const counts = onlyRow(
        await tx
          .select({
            searches: sql<number>`count(*)::int`,
            revealed: sql<number>`count(*) filter (where ${customerLookups.source} = 'shared'
              and ${customerLookups.acceptedAt} is not null)::int`,
          })
          .from(customerLookups)
          .where(month),
      );
      const { canShare } = await readLimits(tx, NOBODY, merchantId);
      return { ...counts, isStopped: await isStoppedFor(tx, merchantId), isPaused: !canShare };
    });
  }

  change(
    actor: Actor,
    merchantId: number,
    { action, note }: z.output<typeof merchantCardBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const label = await merchantName(tx, actor, merchantId);
      const values =
        action === "reopen" ? { reopenedAt: new Date() } : { isStopped: action === "stop" };
      await tx
        .insert(merchantCards)
        .values({ merchantId, ...values })
        .onConflictDoUpdate({
          target: merchantCards.merchantId,
          set: { ...values, updatedAt: new Date() },
        });
      await writeAudit(tx, meta, {
        actor,
        action: "customer.merchant_card",
        entity: { id: merchantId, label },
        after: { change: CHANGES[action], note },
      });
    });
  }
}

const CHANGES = {
  stop: "أُوقفت عنه",
  restart: "أُعيدت له",
  reopen: "فُتحت له العناوين بعد وصوله الحد",
} as const;

async function merchantName(tx: Tx, actor: Actor, merchantId: number): Promise<string> {
  if (actor.scope !== "company") throw forbidden("القرار للإدارة العامة");
  const [merchant] = await tx
    .select({ name: merchants.name })
    .from(merchants)
    .where(eq(merchants.id, merchantId));
  if (!merchant) throw notFound("التاجر");
  return merchant.name;
}
