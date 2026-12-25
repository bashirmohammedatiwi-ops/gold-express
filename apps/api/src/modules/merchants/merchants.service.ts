/** التجار وملفاتهم */
import {
  can,
  type Governorate,
  type Merchant,
  type MerchantFile,
  type merchantCreateBody,
  type merchantListQuery,
  type merchantUpdateBody,
  normalizeIraqiMobile,
  type Store,
  scopeContains,
} from "@dahab/shared";
import { and, desc, eq, ilike, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches, merchants, priceLists, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, escapeLike, IS_OPEN, merchantsInScope } from "../../lib/scope.ts";
import { raisesFees } from "../prices/price-notice.ts";
import { storesOf } from "./stores.service.ts";

export interface MerchantPrice {
  governorate: Governorate;
  areaName: string;
  isCenter: boolean;
  fee: number;
}

function selectMerchants(tx: Tx, where: SQL | undefined, size = PAGE): Promise<Merchant[]> {
  return tx
    .select({
      id: merchants.id,
      name: merchants.name,
      phone: merchants.phone,
      branchId: merchants.branchId,
      branchName: branchNameOf(merchants.branchId),
      priceListId: merchants.priceListId,
      priceListName: priceLists.name,
      address: merchants.address,
      goodsType: merchants.goodsType,
      allowOpen: merchants.allowOpen,
      isActive: merchants.isActive,
      stopReason: merchants.stopReason,
    })
    .from(merchants)
    .leftJoin(priceLists, eq(priceLists.id, merchants.priceListId))
    .where(where)
    .orderBy(desc(merchants.id))
    .limit(size + 1);
}

export async function getMerchant(tx: Tx, id: number): Promise<Merchant> {
  const [row] = await selectMerchants(tx, eq(merchants.id, id));
  if (!row) throw notFound("التاجر");
  return row;
}

function describeMerchant(m: Merchant) {
  return {
    name: m.name,
    phone: m.phone,
    branch: m.branchName,
    priceList: m.priceListName,
    address: m.address,
    goodsType: m.goodsType,
    allowOpen: m.allowOpen ? "مسموح" : "غير مسموح",
    isActive: m.isActive,
    stopReason: m.stopReason,
  };
}

async function assertMerchantInput(
  tx: Tx,
  actor: Actor,
  input: { branchId?: number | undefined; priceListId?: number | null | undefined },
  current?: { branchId: number; priceListId: number | null },
) {
  if (input.branchId !== undefined && input.branchId !== current?.branchId) {
    const [branch] = await tx.select().from(branches).where(eq(branches.id, input.branchId));
    if (!branch) throw invalidField("branchId", "الفرع غير موجود");
    // نقل التاجر ينقل حسابه المالي، فهو قرار الإدارة العامة
    if (current && actor.scope !== "company") throw forbidden("نقل التاجر بيد الإدارة العامة");
    const target = {
      scope: "branch",
      regionId: null,
      branchId: branch.id,
      branchRegionId: branch.regionId,
    } as const;
    if (!scopeContains(actor, target)) throw forbidden();
  }
  // اختيار قائمة الأسعار هو تحديد لسعر التاجر، والأسعار بيد الإدارة العامة
  const newList =
    input.priceListId !== undefined && input.priceListId !== (current?.priceListId ?? null);
  if (newList && !can(actor, "prices.write")) {
    throw new AppError(403, "forbidden", "ربط قائمة الأسعار بيد الإدارة العامة", {
      priceListId: "بيد الإدارة العامة",
    });
  }
  if (newList && input.priceListId) {
    const [list] = await tx.select().from(priceLists).where(eq(priceLists.id, input.priceListId));
    if (!list) throw invalidField("priceListId", "القائمة غير موجودة");
  }
}

/** القائمة الأغلى رفع للسعر، ولا يسري رفع بلا إشعار. الاتفاق طريقه، لأن له تاريخ بداية وقبولاً */
async function assertNoRaise(tx: Tx, before: Merchant, after: Merchant): Promise<void> {
  const senders = (merchant: Merchant, stores: Store[]) =>
    [{ id: null, branchId: merchant.branchId }, ...stores].map((store) => ({
      merchantId: merchant.id,
      storeId: store.id,
      priceListId: merchant.priceListId,
      originBranchId: store.branchId,
    }));
  const stores = await storesOf(tx, after.id);
  const was = senders(before, stores);
  for (const [index, sender] of senders(after, stores).entries()) {
    const old = was[index];
    if (old && (await raisesFees(tx, old, sender))) {
      throw invalidField("priceListId", "هذه القائمة ترفع سعر التاجر. أعدّ له سعراً متفقاً عليه");
    }
  }
}

export class MerchantsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof merchantListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [merchantsInScope(actor)];
      if (query.q) {
        const phone = normalizeIraqiMobile(query.q);
        conditions.push(
          or(
            ilike(merchants.name, `%${escapeLike(query.q)}%`),
            phone ? eq(merchants.phone, phone) : undefined,
          ),
        );
      }
      if (query.status) conditions.push(eq(merchants.isActive, query.status === "active"));
      if (query.branchId) conditions.push(eq(merchants.branchId, query.branchId));
      if (query.cursor) conditions.push(lt(merchants.id, query.cursor));
      const rows = await selectMerchants(tx, and(...conditions), size);
      return pageOf(rows, (merchant) => merchant.id, size);
    });
  }

  file(actor: Actor, id: number): Promise<MerchantFile> {
    return this.#db.asActor(actor, async (tx) => {
      const [merchant] = await selectMerchants(
        tx,
        and(eq(merchants.id, id), merchantsInScope(actor)),
      );
      if (!merchant) throw notFound("التاجر");
      const recent = sql`${shipments.createdAt} > now() - interval '30 days'`;
      const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
      const activity = onlyRow(
        await tx
          .select({
            open: count(IS_OPEN),
            sent: count(recent),
            delivered: count(sql`${recent}
            and ${shipments.status} in ('delivered', 'partially_delivered')`),
            returned: count(sql`${recent} and ${shipments.status} = 'returned'`),
            lastShipmentAt: sql<Date | null>`max(${shipments.createdAt})`.mapWith(
              shipments.createdAt,
            ),
          })
          .from(shipments)
          .where(eq(shipments.merchantId, id)),
      );
      return {
        ...merchant,
        stores: await storesOf(tx, id),
        activity: {
          ...activity,
          lastShipmentAt: activity.lastShipmentAt?.toISOString() ?? null,
        },
      };
    });
  }

  /** ما يدفعه التاجر اليوم لكل منطقة، من الدالة التي تسعّر شحناته نفسها. ما لا سعر له لا يظهر */
  prices(actor: Actor, id: number): Promise<{ name: string; prices: MerchantPrice[] }> {
    return this.#db.asActor(actor, async (tx) => {
      const [merchant] = await selectMerchants(
        tx,
        and(eq(merchants.id, id), merchantsInScope(actor)),
      );
      if (!merchant) throw notFound("التاجر");
      const { rows } = await tx.execute<Omit<MerchantPrice, "fee"> & { fee: string }>(sql`
        select a.governorate, a.name as "areaName", a.is_center as "isCenter", p.fee
        from areas a
        cross join lateral price_for(${id}::int, null, ${merchant.priceListId}::int,
          ${merchant.branchId}::int, a.id, now()) p
        where a.is_active
        order by a.governorate, a.is_center desc, a.name`);
      return { name: merchant.name, prices: rows.map((row) => ({ ...row, fee: Number(row.fee) })) };
    });
  }

  create(actor: Actor, input: z.output<typeof merchantCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      await assertMerchantInput(tx, actor, input);
      const row = onlyRow(await tx.insert(merchants).values(input).returning({ id: merchants.id }));
      const merchant = await getMerchant(tx, row.id);
      await writeAudit(tx, meta, {
        actor,
        action: "merchant.created",
        entity: { id: merchant.id, label: merchant.name },
        branchId: merchant.branchId,
        after: describeMerchant(merchant),
      });
      return { id: row.id };
    });
  }

  update(actor: Actor, id: number, input: z.output<typeof merchantUpdateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [locked] = await tx.select().from(merchants).where(eq(merchants.id, id)).for("update");
      if (!locked) throw notFound("التاجر");
      await assertMerchantInput(tx, actor, input, locked);
      const before = await getMerchant(tx, id);
      const isActive = input.isActive ?? locked.isActive;
      const stopReason = isActive ? null : (input.stopReason ?? locked.stopReason);
      if (!isActive && !stopReason) throw invalidField("stopReason", "اكتب سبب الإيقاف");
      await tx
        .update(merchants)
        .set({ ...input, stopReason })
        .where(eq(merchants.id, id));
      const after = await getMerchant(tx, id);
      if (after.priceListId !== before.priceListId) await assertNoRaise(tx, before, after);
      const diff = changes(describeMerchant(before), describeMerchant(after));
      if (!diff) return;
      await writeAudit(tx, meta, {
        actor,
        action: "merchant.updated",
        entity: { id, label: after.name },
        branchId: after.branchId,
        ...diff,
      });
    });
  }
}
