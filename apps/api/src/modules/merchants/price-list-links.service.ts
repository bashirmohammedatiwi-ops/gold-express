/** ربط التاجر بقائمة أسعار: يطلبه من يحدد الأسعار، ويوافق عليه شخص ثانٍ */
import {
  can,
  type decisionBody,
  type Merchant,
  type PriceListLink,
  type priceListLinkBody,
} from "@dahab/shared";
import { and, eq, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { merchants, priceListLinks, priceLists } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { merchantsInScope } from "../../lib/scope.ts";
import { decisionRights } from "../prices/approval.ts";
import { lockPriceList } from "../prices/price-notice.ts";
import { raisesOn } from "./no-raise.ts";

type Placed = Pick<Merchant, "id" | "branchId" | "priceListId">;

const GENERAL = "السعر العام";
const isPending = eq(priceListLinks.status, "pending");

export const hasPendingPriceList: SQL = sql`${merchants.id} in
  (select ${priceListLinks.merchantId} from ${priceListLinks} where ${isPending})`;

async function needsCompany(tx: Tx, listId: number | null): Promise<boolean> {
  if (listId === null) return false;
  const { rows } = await tx.execute<{ below: boolean }>(
    sql`select price_list_below_floor(${listId}::int) as below`,
  );
  return rows[0]?.below ?? true;
}

async function lockRequestedList(tx: Tx, merchantId: number): Promise<void> {
  const [link] = await tx
    .select({ listId: priceListLinks.priceListId })
    .from(priceListLinks)
    .where(and(eq(priceListLinks.merchantId, merchantId), isPending));
  if (link?.listId) await lockPriceList(tx, link.listId);
}

export async function pendingPriceList(
  tx: Tx,
  actor: Actor,
  merchant: Placed,
): Promise<PriceListLink | null> {
  if (!can(actor, "prices.read")) return null;
  const [row] = await tx
    .select({ link: priceListLinks, priceListName: priceLists.name })
    .from(priceListLinks)
    .leftJoin(priceLists, eq(priceLists.id, priceListLinks.priceListId))
    .where(and(eq(priceListLinks.merchantId, merchant.id), isPending));
  if (!row) return null;
  const { link, priceListName } = row;
  const isBelow = await needsCompany(tx, link.priceListId);
  return {
    id: link.id,
    priceListId: link.priceListId,
    priceListName,
    reason: link.reason,
    preparedByName: link.preparedByName,
    preparedAt: link.preparedAt.toISOString(),
    needsCompany: isBelow,
    can: decisionRights(actor, {
      preparedBy: link.preparedBy,
      merchantBranchId: merchant.branchId,
      needsCompany: isBelow,
    }),
  };
}

export class PriceListLinksService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  request(
    actor: Actor,
    merchantId: number,
    input: z.output<typeof priceListLinkBody>,
    meta: RequestMeta,
  ): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await this.#lock(tx, actor, merchantId);
      const list = await this.#listName(tx, input.priceListId);
      if (input.priceListId === merchant.priceListId) {
        throw invalidField("priceListId", "التاجر على هذه القائمة الآن");
      }
      await this.#assertNoRaise(tx, merchant, input.priceListId);
      const [link] = await tx
        .insert(priceListLinks)
        .values({ ...input, merchantId, preparedBy: actor.id, preparedByName: actor.fullName })
        .returning({ id: priceListLinks.id });
      if (!link) throw notFound("الطلب");
      await writeAudit(tx, meta, {
        actor,
        action: "merchant.list_requested",
        entity: { id: merchantId, label: merchant.name },
        branchId: merchant.branchId,
        after: { priceList: list, reason: input.reason },
      });
      return link;
    });
  }

  decide(
    actor: Actor,
    merchantId: number,
    { approve, note }: z.output<typeof decisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await this.#lock(tx, actor, merchantId);
      await lockRequestedList(tx, merchantId);
      const link = await pendingPriceList(tx, actor, merchant);
      if (!link) throw new AppError(409, "already_decided", "لا طلب ينتظر الموافقة لهذا التاجر");
      if (!(approve ? link.can.approve : link.can.reject)) {
        throw forbidden(
          "توافق عليه الإدارة العامة، أو مدير الفرع إذا لم يقل عن أقل سعر، وليس من طلبه",
        );
      }
      if (!approve && note === null) throw invalidField("note", "اكتب سبب الرفض");
      await tx
        .update(priceListLinks)
        .set({
          status: approve ? "approved" : "rejected",
          decidedBy: actor.id,
          decidedAt: new Date(),
          decisionNote: note,
        })
        .where(eq(priceListLinks.id, link.id));
      const { priceListId } = link;
      if (approve) {
        // الأسعار قد تتغير بين الطلب والموافقة
        await this.#assertNoRaise(tx, merchant, priceListId);
        await tx.update(merchants).set({ priceListId }).where(eq(merchants.id, merchantId));
      }
      const before = approve ? { priceList: await this.#listName(tx, merchant.priceListId) } : null;
      await writeAudit(tx, meta, {
        actor,
        action: approve ? "merchant.list_approved" : "merchant.list_rejected",
        entity: { id: merchantId, label: merchant.name },
        branchId: merchant.branchId,
        ...(before ? { before } : {}),
        after: { priceList: link.priceListName ?? GENERAL, ...(note ? { note } : {}) },
      });
    });
  }

  async #assertNoRaise(tx: Tx, merchant: Placed, priceListId: number | null): Promise<void> {
    if (await raisesOn(tx, merchant, { ...merchant, priceListId })) {
      throw invalidField("priceListId", "هذه القائمة ترفع سعر التاجر. أعدّ له سعراً متفقاً عليه");
    }
  }

  async #lock(tx: Tx, actor: Actor, id: number) {
    const [merchant] = await tx
      .select()
      .from(merchants)
      .where(and(eq(merchants.id, id), merchantsInScope(actor)))
      .for("update");
    if (!merchant) throw notFound("التاجر");
    return merchant;
  }

  async #listName(tx: Tx, id: number | null): Promise<string> {
    if (id === null) return GENERAL;
    const [list] = await tx.select().from(priceLists).where(eq(priceLists.id, id));
    if (!list) throw invalidField("priceListId", "القائمة غير موجودة");
    return list.name;
  }
}
