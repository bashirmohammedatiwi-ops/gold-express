/** الأسعار وقوائمها وقياس أداء الفروع */
import {
  GOVERNORATES,
  type Price,
  type priceListQuery,
  type pricePreviewBody,
  type priceSetBody,
  type sharesSetBody,
} from "@dahab/shared";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { feeShares, priceLists, prices, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import { zoneName } from "../areas/areas.service.ts";
import { getMerchant } from "../merchants/merchants.service.ts";
import { branchName } from "../organization/branches.service.ts";

const startOf = (effectiveFrom: string | null): Date => {
  const now = new Date();
  if (effectiveFrom === null) return now;
  const start = new Date(effectiveFrom);
  if (start.getTime() < now.getTime() - 60_000) {
    throw invalidField("effectiveFrom", "تاريخ البداية لا يكون في الماضي");
  }
  return start;
};

export class PricesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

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
      const row = onlyRow(await tx.insert(priceLists).values({ name }).returning());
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
        ? await branchName(tx, input.originBranchId, "originBranchId")
        : "كل الفروع";
      const row = onlyRow(
        await tx
          .insert(prices)
          .values({ ...input, effectiveFrom })
          .returning(),
      );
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
    if (input.merchantId !== null) return (await getMerchant(tx, input.merchantId)).name;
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
      const volume = onlyRow(result.rows);
      return { count: Number(volume.shipments), total: Number(volume.total) };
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
      const label = input.branchId ? await branchName(tx, input.branchId) : "كل الفروع";
      const row = onlyRow(
        await tx
          .insert(feeShares)
          .values({ ...input, effectiveFrom })
          .returning(),
      );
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
}
