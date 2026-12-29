/** السلفة من الطلب إلى الصرف، وما يسدده التاجر بيده. ما يُخصم من شحناته في repay.ts */
import {
  ADVANCE_VIEWS,
  type Advance,
  type AdvanceAction,
  type AdvanceDetail,
  type AdvanceStepBody,
  type advanceListQuery,
  type advanceRequestBody,
  type advanceTermsBody,
  type CompanyLimit,
  can,
  type MerchantAdvance,
} from "@dahab/shared";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { advances, advanceTerms, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches } from "../../lib/scope.ts";
import { lockMerchantMoney, paidToPartner } from "../payouts/dues.ts";
import { LIMIT, logAdvance, readAdvance, termsOf } from "./advance-file.ts";
import { mostFor, takeStep, tooMuch } from "./advance-steps.ts";
import { actionsFor, advancesWhere, decides, eventsOf, toAdvance } from "./advance-view.ts";
import { type Standing, standingOf } from "./quote.ts";
import { repayFromShipments } from "./repay.ts";

const NOT_NOW: Record<AdvanceAction, string> = {
  approve: "توافق الإدارة العامة، ولا يوافق من طلبها",
  reject: "لا تُرفض الآن",
  pay: "ليست جاهزة للصرف، أو يصرفها غير من وافق عليها",
  repay: "لا سلفة مفتوحة يسددها",
  repay_ready: "لا سلفة مفتوحة يسددها",
  write_off: "الشطب قرار الإدارة العامة، ولا يشطبها من طلبها أو وافق عليها أو صرفها",
};
type Merchant = typeof merchants.$inferSelect;

export class AdvancesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    actor: Actor,
    { view, branchId, cursor }: z.output<typeof advanceListQuery>,
    size = PAGE,
  ): Promise<{ items: Advance[]; nextCursor: number | null }> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await advancesWhere(
        tx,
        actor,
        and(
          inArray(advances.status, [...ADVANCE_VIEWS[view].statuses]),
          branchId ? eq(advances.branchId, branchId) : undefined,
          cursor ? lt(advances.id, cursor) : undefined,
        ),
      )
        .orderBy(desc(advances.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ row }) => row.id, size);
      return { ...page, items: page.items.map((item) => toAdvance(actor, item)) };
    });
  }

  get(actor: Actor, id: number): Promise<AdvanceDetail> {
    return this.#db.asActor(actor, (tx) => viewOne(tx, actor, id));
  }

  ofMerchant(actor: Actor, merchantId: number): Promise<MerchantAdvance> {
    return this.#db.asActor(actor, async (tx) =>
      viewMerchant(tx, actor, await merchantHere(tx, actor, merchantId)),
    );
  }

  request(
    actor: Actor,
    merchantId: number,
    { amount, note }: z.output<typeof advanceRequestBody>,
    meta: RequestMeta,
  ): Promise<AdvanceDetail> {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await merchantHere(tx, actor, merchantId);
      await lockMerchantMoney(tx, merchantId);
      if (merchant.payeeId !== null) throw paidToPartner();
      const ceiling = await termsOf(tx, merchantId);
      if (!(await LIMIT.isOpen(tx)) || ceiling === null) throw stillClosed();
      assertStanding(merchant, await standingOf(tx, merchant));
      if (amount > ceiling) throw tooMuch(ceiling);
      const [live] = await elevated(tx, () =>
        tx.select({ id: advances.id }).from(advances).where(isLive(merchantId)),
      );
      if (live) throw new AppError(409, "advance_live", "للتاجر سلفة لم تنتهِ");
      const row = await elevated(tx, async () =>
        onlyRow(
          await tx
            .insert(advances)
            .values({
              merchantId,
              merchantName: merchant.name,
              branchId: merchant.branchId,
              amount,
              requestNote: note,
              requestedBy: actor.id,
              requestedByName: actor.fullName,
            })
            .returning(),
        ),
      );
      const by = { actor, meta };
      await logAdvance(tx, row, by, {
        event: "requested",
        action: "advance.requested",
        amount,
        note,
      });
      return viewOne(tx, actor, row.id);
    });
  }

  /**
   * مال التاجر مقفل، وحسابه محدّث، قبل كل خطوة. وما خُصم من شحناته يُحفظ وحده أولاً: إذا رُفضت
   * الخطوة لأن الباقي تغيّر، وجد الموظف الرقم الجديد أمامه
   */
  async step(
    actor: Actor,
    id: number,
    body: AdvanceStepBody,
    meta: RequestMeta,
  ): Promise<AdvanceDetail> {
    const merchantId = await this.#db.asActor(actor, async (tx) => {
      const [seen] = await advancesWhere(tx, actor, eq(advances.id, id));
      if (!seen) throw notFound("السلفة");
      await lockMerchantMoney(tx, seen.row.merchantId);
      await repayFromShipments(tx, seen.row.merchantId);
      return seen.row.merchantId;
    });
    return this.#db.asActor(actor, async (tx) => {
      await lockMerchantMoney(tx, merchantId);
      await repayFromShipments(tx, merchantId);
      const row = await readAdvance(tx, id);
      if (!actionsFor(actor, row).includes(body.step)) throw forbidden(NOT_NOW[body.step]);
      await takeStep(tx, row, { actor, meta }, body);
      return viewOne(tx, actor, id);
    });
  }

  /** إغلاقها له لا يمس سلفة صُرفت */
  setTerms(
    actor: Actor,
    merchantId: number,
    { ceiling, note }: z.output<typeof advanceTermsBody>,
    meta: RequestMeta,
  ): Promise<MerchantAdvance> {
    return this.#db.asActor(actor, async (tx) => {
      if (!decides(actor)) throw forbidden("تفتحها الإدارة العامة وحدها");
      const merchant = await merchantHere(tx, actor, merchantId);
      await lockMerchantMoney(tx, merchantId);
      const before = await termsOf(tx, merchantId);
      if (before === ceiling) return viewMerchant(tx, actor, merchant);
      await elevated(tx, () =>
        tx
          .insert(advanceTerms)
          .values({ merchantId, ceiling })
          .onConflictDoUpdate({ target: advanceTerms.merchantId, set: { ceiling } }),
      );
      await writeAudit(tx, meta, {
        actor,
        action: "advance.terms_set",
        entity: { id: merchantId, label: merchant.name },
        branchId: merchant.branchId,
        before: { ceiling: before },
        after: { ceiling, note },
      });
      return viewMerchant(tx, actor, merchant);
    });
  }

  limit(actor: Actor): Promise<CompanyLimit> {
    return this.#db.asActor(actor, LIMIT.view);
  }

  setLimit(actor: Actor, limit: number, meta: RequestMeta): Promise<CompanyLimit> {
    return this.#db.asActor(actor, (tx) => {
      if (!decides(actor)) throw forbidden("تحدده الإدارة العامة وحدها");
      return LIMIT.set(tx, actor, limit, meta);
    });
  }
}

const stillClosed = () => new AppError(409, "advances_closed", "لم تفتح الإدارة العامة السلفة له");

function assertStanding(merchant: Merchant, { conditions }: Standing): void {
  if (!merchant.isActive) throw new AppError(409, "merchant_stopped", "حساب التاجر متوقف");
  if (conditions.some(({ isMet }) => !isMet)) {
    throw new AppError(409, "conditions_unmet", "لم تتحقق شروط السلفة لهذا التاجر");
  }
}

const isLive = (merchantId: number) =>
  and(
    eq(advances.merchantId, merchantId),
    inArray(advances.status, ["requested", "approved", "open"]),
  );

async function merchantHere(tx: Tx, actor: Actor, id: number): Promise<Merchant> {
  const [merchant] = await tx
    .select()
    .from(merchants)
    .where(and(eq(merchants.id, id), inBranches(actor, merchants.branchId)));
  if (!merchant) throw notFound("التاجر");
  return merchant;
}

async function viewOne(tx: Tx, actor: Actor, id: number): Promise<AdvanceDetail> {
  const [found] = await advancesWhere(tx, actor, eq(advances.id, id));
  if (!found) throw notFound("السلفة");
  const { row } = found;
  const waits = row.status === "approved";
  return {
    ...toAdvance(actor, found),
    payable: waits ? Math.min(row.amount, await mostFor(tx, row)) : null,
    events: await eventsOf(tx, id),
  };
}

async function viewMerchant(tx: Tx, actor: Actor, merchant: Merchant): Promise<MerchantAdvance> {
  const [current] = await advancesWhere(tx, actor, isLive(merchant.id));
  const isOpen = await LIMIT.isOpen(tx);
  const ceiling = await termsOf(tx, merchant.id);
  const { quote, conditions } = await standingOf(tx, merchant);
  return {
    isOpen,
    ceiling,
    current: current ? toAdvance(actor, current) : null,
    quote: countsCash(actor) ? null : quote,
    conditions,
    canRequest:
      can(actor, "advances.request") &&
      isOpen &&
      !current &&
      merchant.isActive &&
      ceiling !== null &&
      conditions.every(({ isMet }) => isMet),
    canSetTerms: decides(actor),
  };
}
