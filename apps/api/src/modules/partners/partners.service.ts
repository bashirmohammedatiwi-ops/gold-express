/** الإدارة العامة تجعل حساب تاجر شريكاً، وتتفق معه لمن يخرج مال تجاره */
import type { Partner, PartnerLink, partnerBody, partnerLinksQuery } from "@dahab/shared";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchantDues, merchants, partnerLinks, partners, payouts } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { needsMessages } from "../../lib/messages.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches } from "../../lib/scope.ts";
import { lockMerchantMoney, PAYOUT_IS_OPEN, UNPAID } from "../payouts/dues.ts";

export class PartnersService {
  readonly #db: Db;
  /** تجاره يوافقون عليه برمز يصل هواتفهم، فلا يبدأ والرسائل مغلقة */
  readonly #canStart: boolean;

  constructor(db: Db, canStart: boolean) {
    this.#db = db;
    this.#canStart = canStart;
  }

  /** null لتاجر ليس شريكاً */
  get(actor: Actor, merchantId: number): Promise<Partner | null> {
    return this.#db.asActor(actor, async (tx) => {
      await merchantHere(tx, actor, merchantId);
      return view(tx, merchantId);
    });
  }

  save(
    actor: Actor,
    merchantId: number,
    { isActive, ...agreed }: z.output<typeof partnerBody>,
    meta: RequestMeta,
  ): Promise<Partner | null> {
    assertCompany(actor);
    if (isActive && !this.#canStart) throw needsMessages("يُفتح حساب الشريك");
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, merchantId);
      if (merchant.partnerId !== null) {
        throw new AppError(409, "partner_of_partner", "هذا الحساب فتحه شريك، فلا يصير شريكاً");
      }
      const before = await view(tx, merchantId);
      const values = { ...agreed, stoppedAt: isActive ? null : new Date() };
      await tx
        .insert(partners)
        .values({ merchantId, createdBy: actor.id, ...values })
        .onConflictDoUpdate({ target: partners.merchantId, set: values });
      await writeAudit(tx, meta, {
        ...{ actor, merchantId, branchId: merchant.branchId, action: "partner.saved" },
        entity: { id: merchantId, label: merchant.name },
        before: before && {
          ...{ pays: before.pays, requestsPerMinute: before.requestsPerMinute },
          isActive: before.isActive,
        },
        after: { ...agreed, isActive },
      });
      return view(tx, merchantId);
    });
  }

  links(
    actor: Actor,
    merchantId: number,
    { cursor }: z.output<typeof partnerLinksQuery>,
    size = PAGE,
  ): Promise<{ items: PartnerLink[]; nextCursor: number | null }> {
    return this.#db.asActor(actor, async (tx) => {
      await merchantHere(tx, actor, merchantId);
      // تجاره في فروع كثيرة، ومن يرى الشريك يرى أسماءهم
      const rows = await elevated(tx, () =>
        tx
          .select({ link: partnerLinks, merchant: merchants })
          .from(partnerLinks)
          .innerJoin(merchants, eq(merchants.id, partnerLinks.merchantId))
          .where(
            and(
              eq(partnerLinks.partnerId, merchantId),
              cursor === undefined ? undefined : lt(partnerLinks.id, cursor),
            ),
          )
          .orderBy(desc(partnerLinks.id))
          .limit(size + 1),
      );
      return pageOf(rows.map(toLink), ({ id }) => id, size);
    });
  }

  /** انتهى الاتفاق مع الشريك أو طلب التاجر: ما لم يُدفع بعد، وما يأتي، يخرج للتاجر نفسه */
  payDirectly(actor: Actor, merchantId: number, note: string, meta: RequestMeta): Promise<void> {
    assertCompany(actor);
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, merchantId);
      const { payeeId } = merchant;
      if (payeeId === null) return;
      if (merchant.mergedInto !== null) {
        throw new AppError(409, "merged", "ضُم هذا الحساب إلى حساب آخر، وماله يخرج معه");
      }
      await lockMerchantMoney(tx, payeeId);
      await elevated(tx, async () => {
        const isOpen = and(eq(payouts.merchantId, payeeId), PAYOUT_IS_OPEN);
        if ((await tx.$count(payouts, isOpen)) > 0) {
          throw new AppError(409, "payout_open", "للشريك دفعة لم تنتهِ. أنهِها أو ألغِها أولاً");
        }
        await tx.update(merchants).set({ payeeId: null }).where(eq(merchants.id, merchantId));
        await tx
          .update(merchantDues)
          .set({ payeeId: null })
          .where(and(eq(merchantDues.merchantId, merchantId), UNPAID));
      });
      await writeAudit(tx, meta, {
        ...{ actor, merchantId, branchId: merchant.branchId, action: "partner.money_split" },
        entity: { id: merchantId, label: merchant.name },
        before: { payee: payeeId },
        after: { note },
      });
    });
  }
}

/** تجار الشريك في كل الفروع */
export function assertCompany({ scope }: Actor): void {
  if (scope !== "company") throw forbidden("الشركاء تضبطهم الإدارة العامة");
}

export async function merchantHere(tx: Tx, actor: Actor, id: number) {
  const [merchant] = await tx
    .select()
    .from(merchants)
    .where(and(eq(merchants.id, id), inBranches(actor, merchants.branchId)));
  if (!merchant) throw notFound("التاجر");
  return merchant;
}

export async function view(tx: Tx, merchantId: number): Promise<Partner | null> {
  const [partner] = await tx.select().from(partners).where(eq(partners.merchantId, merchantId));
  if (!partner) return null;
  const count = (status: "active" | "waiting") =>
    sql<number>`count(*) filter (where ${eq(partnerLinks.status, status)})::int`;
  const [links] = await tx
    .select({ merchants: count("active"), waiting: count("waiting") })
    .from(partnerLinks)
    .where(eq(partnerLinks.partnerId, merchantId));
  return {
    ...{ pays: partner.pays, requestsPerMinute: partner.requestsPerMinute },
    isActive: partner.stoppedAt === null,
    ...(links ?? { merchants: 0, waiting: 0 }),
  };
}

const toLink = ({
  link,
  merchant,
}: {
  link: typeof partnerLinks.$inferSelect;
  merchant: typeof merchants.$inferSelect;
}): PartnerLink => ({
  ...{ id: link.id, merchantId: link.merchantId, name: merchant.name },
  ...{ reference: link.reference, status: link.status },
  isOpened: merchant.partnerId === link.partnerId,
  isPaidToPartner: merchant.payeeId === link.partnerId,
  askedAt: link.askedAt.toISOString(),
});
