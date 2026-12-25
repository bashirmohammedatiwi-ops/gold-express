/** المناطق والتجار والأسعار: ما تحتاجه الشحنة قبل إنشائها */
import type {
  Area,
  areaCreateBody,
  areaUpdateBody,
  Merchant,
  merchantCreateBody,
  merchantListQuery,
  merchantUpdateBody,
  Price,
  priceListQuery,
  pricePreviewBody,
  priceSetBody,
  sharesSetBody,
} from "@dahab/shared";
import { GOVERNORATES, normalizeIraqiMobile, scopeContains } from "@dahab/shared";
import { and, asc, desc, eq, ilike, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../db/client.ts";
import {
  areas,
  branches,
  feeShares,
  merchants,
  priceLists,
  prices,
  shipments,
} from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { changes, writeAudit } from "../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../lib/errors.ts";
import { branchNameOf, escapeLike, inBranches } from "./scope.ts";

const PAGE = 50;
const zoneName = (isCenter: boolean) => (isCenter ? "مركز المحافظة" : "أطراف المحافظة");

export interface FeeQuery {
  merchantId: number;
  priceListId: number | null;
  originBranchId: number;
  area: { governorate: string; isCenter: boolean; branchId: number };
  /** وقت إنشاء الشحنة، حتى لا يغيرها سعر جديد */
  at: Date;
}

export interface PricedFee {
  fee: number;
  destinationShare: number;
}

/** الأجرة، وما يُحسب منها لأداء فرع التوصيل. غياب القياس لا يوقف إنشاء شحنة */
export async function priceShipment(tx: Tx, q: FeeQuery): Promise<PricedFee> {
  const at = q.at.toISOString();
  const { governorate, isCenter, branchId } = q.area;
  const result = await tx.execute<{ fee: string | null }>(sql`select price_for(
    ${q.merchantId}::int, ${q.priceListId}::int, ${q.originBranchId}::int,
    ${governorate}, ${isCenter}::boolean, ${at}::timestamptz) as fee`);
  const fee = result.rows[0]?.fee;
  if (fee === null || fee === undefined) {
    throw new AppError(409, "no_price", "لا يوجد سعر لهذه الوجهة. أضفه من صفحة الأسعار", {
      areaId: "لا يوجد سعر لهذه الوجهة",
    });
  }
  const [shares] = await tx
    .select()
    .from(feeShares)
    .where(
      and(
        eq(feeShares.isCenter, isCenter),
        or(eq(feeShares.branchId, branchId), isNull(feeShares.branchId)),
        sql`${feeShares.effectiveFrom} <= ${at}::timestamptz`,
      ),
    )
    .orderBy(sql`${feeShares.branchId} is null`, desc(feeShares.effectiveFrom), desc(feeShares.id))
    .limit(1);
  return {
    fee: Number(fee),
    destinationShare: Math.min(shares?.destinationShare ?? 0, Number(fee)),
  };
}

const startOf = (effectiveFrom: string | null): Date => {
  const now = new Date();
  if (effectiveFrom === null) return now;
  const start = new Date(effectiveFrom);
  if (start.getTime() < now.getTime() - 60_000) {
    throw invalidField("effectiveFrom", "تاريخ البداية لا يكون في الماضي");
  }
  return start;
};

export class CatalogService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  // ─── المناطق ───
  listAreas(actor: Actor): Promise<Area[]> {
    return this.#db.asActor(actor, (tx) =>
      tx
        .select({
          id: areas.id,
          governorate: areas.governorate,
          name: areas.name,
          isCenter: areas.isCenter,
          branchId: areas.branchId,
          branchName: branchNameOf(areas.branchId),
          isActive: areas.isActive,
        })
        .from(areas)
        .orderBy(asc(areas.governorate), desc(areas.isCenter), asc(areas.name)),
    );
  }

  createArea(actor: Actor, input: z.output<typeof areaCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const branch = await this.#branchName(tx, input.branchId);
      const [row] = await tx.insert(areas).values(input).returning();
      if (!row) throw new Error("insert returned no row");
      await writeAudit(tx, meta, {
        actor,
        action: "area.created",
        entity: { id: row.id, label: row.name },
        after: this.#describeArea(row, branch),
      });
      return { id: row.id };
    });
  }

  updateArea(actor: Actor, id: number, input: z.output<typeof areaUpdateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [before] = await tx.select().from(areas).where(eq(areas.id, id)).for("update");
      if (!before) throw notFound("المنطقة");
      const next = { ...before, ...input };
      const diff = changes(
        this.#describeArea(before, await this.#branchName(tx, before.branchId)),
        this.#describeArea(next, await this.#branchName(tx, next.branchId)),
      );
      if (!diff) return;
      await tx.update(areas).set(input).where(eq(areas.id, id));
      await writeAudit(tx, meta, {
        actor,
        action: "area.updated",
        entity: { id, label: next.name },
        ...diff,
      });
    });
  }

  #describeArea(area: typeof areas.$inferSelect, branch: string) {
    return {
      name: area.name,
      governorate: GOVERNORATES[area.governorate],
      center: zoneName(area.isCenter),
      branch,
      isActive: area.isActive,
    };
  }

  // ─── التجار ───
  listMerchants(actor: Actor, query: z.output<typeof merchantListQuery>) {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [inBranches(actor, merchants.branchId)];
      if (query.q) {
        const phone = normalizeIraqiMobile(query.q);
        conditions.push(
          or(
            ilike(merchants.name, `%${escapeLike(query.q)}%`),
            phone ? eq(merchants.phone, phone) : undefined,
          ),
        );
      }
      if (query.branchId) conditions.push(eq(merchants.branchId, query.branchId));
      if (query.cursor) conditions.push(lt(merchants.id, query.cursor));
      const rows = await this.#selectMerchants(tx, and(...conditions));
      const items = rows.slice(0, PAGE);
      return { items, nextCursor: rows.length > PAGE ? (items.at(-1)?.id ?? null) : null };
    });
  }

  #selectMerchants(tx: Tx, where: SQL | undefined): Promise<Merchant[]> {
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
      .limit(PAGE + 1);
  }

  createMerchant(actor: Actor, input: z.output<typeof merchantCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      await this.#assertMerchantInput(tx, actor, input);
      const [row] = await tx.insert(merchants).values(input).returning({ id: merchants.id });
      if (!row) throw new Error("insert returned no row");
      const merchant = await this.#merchant(tx, row.id);
      await writeAudit(tx, meta, {
        actor,
        action: "merchant.created",
        entity: { id: merchant.id, label: merchant.name },
        branchId: merchant.branchId,
        after: this.#describeMerchant(merchant),
      });
      return { id: row.id };
    });
  }

  updateMerchant(
    actor: Actor,
    id: number,
    input: z.output<typeof merchantUpdateBody>,
    meta: RequestMeta,
  ) {
    return this.#db.asActor(actor, async (tx) => {
      const [locked] = await tx.select().from(merchants).where(eq(merchants.id, id)).for("update");
      if (!locked) throw notFound("التاجر");
      await this.#assertMerchantInput(tx, actor, input, locked);
      const before = await this.#merchant(tx, id);
      const isActive = input.isActive ?? locked.isActive;
      const stopReason = isActive ? null : (input.stopReason ?? locked.stopReason);
      if (!isActive && !stopReason) throw invalidField("stopReason", "اكتب سبب الإيقاف");
      await tx
        .update(merchants)
        .set({ ...input, stopReason })
        .where(eq(merchants.id, id));
      const after = await this.#merchant(tx, id);
      const diff = changes(this.#describeMerchant(before), this.#describeMerchant(after));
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

  async #assertMerchantInput(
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
    if (newList && actor.role !== "hq_admin") {
      throw new AppError(403, "forbidden", "ربط قائمة الأسعار بيد الإدارة العامة", {
        priceListId: "بيد الإدارة العامة",
      });
    }
    if (newList && input.priceListId) {
      const [list] = await tx.select().from(priceLists).where(eq(priceLists.id, input.priceListId));
      if (!list) throw invalidField("priceListId", "القائمة غير موجودة");
    }
  }

  async #merchant(tx: Tx, id: number): Promise<Merchant> {
    const [row] = await this.#selectMerchants(tx, eq(merchants.id, id));
    if (!row) throw notFound("التاجر");
    return row;
  }

  #describeMerchant(m: Merchant) {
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

  // ─── الأسعار ───
  listPriceLists(actor: Actor) {
    return this.#db.asActor(actor, (tx) =>
      tx
        .select({
          id: priceLists.id,
          name: priceLists.name,
          merchantCount: sql<number>`(select count(*)::int from merchants m
            where m.price_list_id = "price_lists"."id")`,
        })
        .from(priceLists)
        .orderBy(asc(priceLists.name)),
    );
  }

  createPriceList(actor: Actor, name: string, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx.insert(priceLists).values({ name }).returning();
      if (!row) throw new Error("insert returned no row");
      await writeAudit(tx, meta, {
        actor,
        action: "price.list_created",
        entity: { id: row.id, label: name },
      });
      return { id: row.id };
    });
  }

  /** الأسعار السارية والقادمة لمستوى واحد: تاجر، أو قائمة، أو السعر العام */
  listPrices(actor: Actor, query: z.output<typeof priceListQuery>): Promise<Price[]> {
    return this.#db.asActor(actor, async (tx) => {
      const owner = query.merchantId
        ? eq(prices.merchantId, query.merchantId)
        : query.priceListId
          ? eq(prices.priceListId, query.priceListId)
          : and(isNull(prices.merchantId), isNull(prices.priceListId));
      const rows = await tx
        .select()
        .from(prices)
        .where(owner)
        .orderBy(
          asc(prices.governorate),
          desc(prices.isCenter),
          asc(prices.originBranchId),
          desc(prices.effectiveFrom),
          desc(prices.id),
        );
      const now = Date.now();
      const current = new Set<string>();
      return rows
        .filter((row) => {
          if (row.effectiveFrom.getTime() > now) return true;
          const key = `${row.governorate}:${row.isCenter}:${row.originBranchId}`;
          if (current.has(key)) return false;
          current.add(key);
          return row.fee !== null;
        })
        .map(({ createdAt: _, ...row }) => ({
          ...row,
          effectiveFrom: row.effectiveFrom.toISOString(),
        }));
    });
  }

  setPrice(actor: Actor, input: z.output<typeof priceSetBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const effectiveFrom = startOf(input.effectiveFrom);
      const label = await this.#priceOwner(tx, input);
      const origin = input.originBranchId
        ? await this.#branchName(tx, input.originBranchId, "originBranchId")
        : "كل الفروع";
      const [row] = await tx
        .insert(prices)
        .values({ ...input, effectiveFrom })
        .returning();
      if (!row) throw new Error("insert returned no row");
      await writeAudit(tx, meta, {
        actor,
        action: "price.set",
        entity: { id: row.id, label },
        after: {
          governorate: GOVERNORATES[input.governorate],
          center: zoneName(input.isCenter),
          origin,
          fee: input.fee ?? "أُنهي السعر",
          effectiveFrom: effectiveFrom.toISOString(),
        },
      });
      return { id: row.id };
    });
  }

  async #priceOwner(tx: Tx, input: { merchantId: number | null; priceListId: number | null }) {
    if (input.merchantId !== null) return (await this.#merchant(tx, input.merchantId)).name;
    if (input.priceListId === null) return "السعر العام";
    const [list] = await tx.select().from(priceLists).where(eq(priceLists.id, input.priceListId));
    if (!list) throw invalidField("priceListId", "القائمة غير موجودة");
    return list.name;
  }

  /**
   * يحسب أجرة شحنات آخر 30 يوماً قبل السعر المقترح وبعده.
   * نضيف السعر داخل معاملة نلغيها، فتُستعمل قاعدة الاختيار نفسها التي تعمل عند الإنشاء.
   */
  async previewPrice(actor: Actor, input: z.output<typeof pricePreviewBody>) {
    const rollback = new Error("preview");
    let answer = { shipments: 0, before: 0, after: 0 };
    const total = async (tx: Tx) => {
      const result = await tx.execute<{ shipments: string; total: string }>(sql`
        with volume as (
          select s.merchant_id, m.price_list_id, s.origin_branch_id, count(*) as n
          from ${shipments} s
          join merchants m on m.id = s.merchant_id
          join areas a on a.id = s.area_id
          where s.created_at > now() - interval '30 days'
            and s.governorate = ${input.governorate} and a.is_center = ${input.isCenter}
            and (${input.merchantId}::int is null or s.merchant_id = ${input.merchantId})
            and (${input.priceListId}::int is null or m.price_list_id = ${input.priceListId})
            and (${input.originBranchId}::int is null
              or s.origin_branch_id = ${input.originBranchId})
          group by 1, 2, 3
        )
        select coalesce(sum(n), 0) as shipments,
          coalesce(sum(n * price_for(merchant_id, price_list_id, origin_branch_id,
            ${input.governorate}, ${input.isCenter}, clock_timestamp())), 0) as total
        from volume`);
      return { count: Number(result.rows[0]?.shipments), total: Number(result.rows[0]?.total) };
    };
    try {
      await this.#db.asActor(actor, async (tx) => {
        await this.#priceOwner(tx, input);
        const before = await total(tx);
        await tx.insert(prices).values({ ...input, effectiveFrom: new Date() });
        const after = await total(tx);
        answer = { shipments: before.count, before: before.total, after: after.total };
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    return answer;
  }

  listShares(actor: Actor) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select()
        .from(feeShares)
        .orderBy(
          sql`${feeShares.branchId} nulls first`,
          desc(feeShares.isCenter),
          desc(feeShares.effectiveFrom),
          desc(feeShares.id),
        );
      return rows.map(({ createdAt: _, ...row }) => ({
        ...row,
        effectiveFrom: row.effectiveFrom.toISOString(),
      }));
    });
  }

  setShares(actor: Actor, input: z.output<typeof sharesSetBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const effectiveFrom = startOf(input.effectiveFrom);
      const label = input.branchId ? await this.#branchName(tx, input.branchId) : "كل الفروع";
      const [row] = await tx
        .insert(feeShares)
        .values({ ...input, effectiveFrom })
        .returning();
      if (!row) throw new Error("insert returned no row");
      await writeAudit(tx, meta, {
        actor,
        action: "price.shares_set",
        entity: { id: row.id, label },
        after: {
          center: zoneName(input.isCenter),
          destinationShare: input.destinationShare,
          effectiveFrom: effectiveFrom.toISOString(),
        },
      });
      return { id: row.id };
    });
  }

  async #branchName(tx: Tx, id: number, field = "branchId"): Promise<string> {
    const [row] = await tx.select().from(branches).where(eq(branches.id, id));
    if (!row) throw invalidField(field, "الفرع غير موجود");
    return row.name;
  }
}
