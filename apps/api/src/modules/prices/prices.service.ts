/** الأسعار وقوائمها وقياس أداء الفروع */
import {
  type decisionBody,
  PRICE_NOTICE_DAYS,
  type Price,
  type PriceRequest,
  type priceFileQuery,
  type priceListQuery,
  type pricePreviewBody,
  type priceSetBody,
  type SetupResult,
  type sharesSetBody,
} from "@dahab/shared";
import { and, asc, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { feeShares, merchants, priceLists, prices } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { invalidField } from "../../lib/errors.ts";
import { rehearse } from "../../lib/rehearsal.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { holdSender, isJustSent, same } from "../../lib/sent-twice.ts";
import { SetupFiles } from "../../lib/tables/setup-file.ts";
import { zoneName } from "../areas/areas.service.ts";
import { branchName } from "../organization/branches.service.ts";
import { receivePrices } from "./price-file.ts";
import { endedFee, hasNotice, listedFee, lockPriceList } from "./price-notice.ts";
import {
  decideRequest,
  describePrice,
  isBelowFloor,
  pendingPrices,
  requestPrice,
} from "./price-requests.ts";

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
  readonly #files: SetupFiles;

  constructor(db: Db) {
    this.#db = db;
    this.#files = new SetupFiles(db);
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

  /** الأسعار السارية والقادمة لقائمة واحدة، أو السعر العام */
  listPrices(actor: Actor, query: z.output<typeof priceListQuery>): Promise<Price[]> {
    return this.#db.asActor(actor, async (tx) => {
      const owner = query.priceListId
        ? eq(prices.priceListId, query.priceListId)
        : isNull(prices.priceListId);
      const rows = await tx
        .select({
          ...getTableColumns(prices),
          originBranchName: branchNameOf(prices.originBranchId),
        })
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

  /** يسري السعر، أو ينتظر شخصاً ثانياً إذا كان تحت الحد وعلى قائمته تجار */
  setPrice(actor: Actor, input: z.output<typeof priceSetBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, (tx) => this.#set(tx, actor, input, meta));
  }

  receiveFile(
    actor: Actor,
    file: { bytes: Buffer } & z.output<typeof priceFileQuery>,
    meta: RequestMeta,
  ): Promise<SetupResult> {
    return receivePrices(this.#files, actor, file, (tx, price) =>
      this.#set(tx, actor, price, meta),
    );
  }

  async #set(tx: Tx, actor: Actor, input: z.output<typeof priceSetBody>, meta: RequestMeta) {
    const { priceListId, fee } = input;
    const price = { ...input, effectiveFrom: startOf(input.effectiveFrom) };
    if (priceListId === null || fee === null) return this.#add(tx, actor, price, meta);
    await lockPriceList(tx, priceListId);
    const waits =
      (await this.#hasMerchants(tx, priceListId)) && (await isBelowFloor(tx, { ...input, fee }));
    return waits
      ? requestPrice(tx, actor, { ...price, priceListId, fee }, meta)
      : this.#add(tx, actor, price, meta);
  }

  listRequests(actor: Actor): Promise<PriceRequest[]> {
    return this.#db.asActor(actor, (tx) => pendingPrices(tx, actor));
  }

  decide(
    actor: Actor,
    id: number,
    { approve, note }: z.output<typeof decisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const request = await decideRequest(tx, actor, id, { approve, note }, meta);
      if (!approve) return;
      const now = new Date();
      await this.#add(
        tx,
        actor,
        {
          priceListId: request.priceListId,
          originBranchId: request.originBranchId,
          governorate: request.governorate,
          isCenter: request.isCenter,
          fee: request.fee,
          effectiveFrom: request.effectiveFrom > now ? request.effectiveFrom : now,
        },
        meta,
      );
    });
  }

  async #add(
    tx: Tx,
    actor: Actor,
    price: typeof prices.$inferInsert,
    meta: RequestMeta,
  ): Promise<{ id: number; waits: false }> {
    const target = {
      ...price,
      priceListId: price.priceListId ?? null,
      originBranchId: price.originBranchId ?? null,
    };
    const { effectiveFrom } = price;
    const label = await this.#listName(tx, target.priceListId);
    const before =
      (await listedFee(tx, target, effectiveFrom)) ?? (await endedFee(tx, target, effectiveFrom));
    const row = onlyRow(await tx.insert(prices).values(price).returning());
    const after = await listedFee(tx, target, effectiveFrom);
    const raises = before !== null && after !== null && after > before;
    if (raises && !hasNotice(effectiveFrom) && (await this.#hasMerchants(tx, target.priceListId))) {
      throw invalidField(
        "effectiveFrom",
        `رفع السعر يحتاج إشعار التجار قبل ${PRICE_NOTICE_DAYS} يوماً`,
      );
    }
    await writeAudit(tx, meta, {
      actor,
      action: "price.set",
      entity: { id: row.id, label },
      after: await describePrice(tx, row),
    });
    return { id: row.id, waits: false };
  }

  async #hasMerchants(tx: Tx, priceListId: number | null): Promise<boolean> {
    const [one] = await tx
      .select({ id: merchants.id })
      .from(merchants)
      .where(priceListId === null ? undefined : eq(merchants.priceListId, priceListId))
      .limit(1);
    return one !== undefined;
  }

  async #listName(tx: Tx, priceListId: number | null): Promise<string> {
    if (priceListId === null) return "السعر العام";
    const [list] = await tx.select().from(priceLists).where(eq(priceLists.id, priceListId));
    if (!list) throw invalidField("priceListId", "القائمة غير موجودة");
    return list.name;
  }

  /**
   * يحسب أجرة شحنات آخر 30 يوماً قبل السعر المقترح وبعده.
   * نضيف السعر داخل معاملة نلغيها، فتُستعمل قاعدة الاختيار نفسها التي تعمل عند الإنشاء.
   */
  async previewPrice(actor: Actor, input: z.output<typeof pricePreviewBody>) {
    const total = async (tx: Tx) => {
      const { rows } = await tx.execute<{ shipments: string; total: string }>(sql`
        select * from fees_to_zone(${input.governorate}, ${input.isCenter},
          ${input.priceListId}::int, ${input.originBranchId}::int)`);
      const fees = onlyRow(rows);
      return { count: Number(fees.shipments), total: Number(fees.total) };
    };
    return rehearse(this.#db, actor, async (tx) => {
      await this.#listName(tx, input.priceListId);
      const before = await total(tx);
      await tx.insert(prices).values({ ...input, effectiveFrom: new Date() });
      const after = await total(tx);
      return {
        keep: false,
        result: { shipments: before.count, before: before.total, after: after.total },
      };
    });
  }

  listShares(actor: Actor) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ ...getTableColumns(feeShares), branchName: branchNameOf(feeShares.branchId) })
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
      await holdSender(tx, actor.id);
      // «من الآن» يختلف وقته بين الضغطتين، فنقارن آخر ما وُضع لهذا المكان
      const [last] = await tx
        .select()
        .from(feeShares)
        .where(
          and(
            isJustSent(feeShares.createdAt),
            same(feeShares.branchId, input.branchId),
            eq(feeShares.isCenter, input.isCenter),
          ),
        )
        .orderBy(desc(feeShares.id))
        .limit(1);
      const isSameStart =
        input.effectiveFrom === null
          ? last && last.effectiveFrom <= effectiveFrom
          : last?.effectiveFrom.getTime() === effectiveFrom.getTime();
      if (last?.destinationShare === input.destinationShare && isSameStart) return { id: last.id };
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
