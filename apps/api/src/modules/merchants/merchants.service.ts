/** التجار وملفاتهم */
import {
  type Governorate,
  type MERCHANT_STATES,
  type Merchant,
  type MerchantFile,
  type merchantCreateBody,
  type merchantListQuery,
  type merchantUpdateBody,
  normalizeIraqiMobile,
  scopeContains,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { branches, carriers, merchants, priceLists, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import {
  branchNameOf,
  escapeLike,
  IS_DELIVERED,
  IS_OPEN,
  merchantsInScope,
} from "../../lib/scope.ts";
import { repayAll } from "../advances/repay.ts";
import { pauseEarlyPay } from "../early-pay/pause.ts";
import { moveOwnerPhone, openOwnerAccount } from "../merchant-team/owner-account.ts";
import { askOnClash, assertPhoneFree, claimClash } from "../merchant-team/phone-clash.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { raisesOn } from "./no-raise.ts";
import { hasPendingPriceList, pendingPriceList } from "./price-list-links.service.ts";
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
      trustReason: merchants.trustReason,
      noFollowUpReason: merchants.noFollowUpReason,
      merged: sql<Merchant["merged"]>`(select coalesce(
        json_agg(json_build_object('id', old.id, 'name', old.name, 'phone', old.phone)
          order by old.id), '[]') from ${merchants} old where old.merged_into = ${merchants.id})`,
    })
    .from(merchants)
    .leftJoin(priceLists, eq(priceLists.id, merchants.priceListId))
    .where(where)
    .orderBy(desc(merchants.id))
    .limit(size + 1);
}

/** شركة التوصيل حساب تاجر، ومكانها في قائمة الشركات */
const IS_NOT_CARRIER = sql`not exists (select 1 from ${carriers}
  where ${carriers.merchantId} = ${merchants.id})`;

/** باسمه أو هاتفه أو رقمه القديم، أو بما كان لحساب ضُم إليه */
function namedAs(q: string): SQL {
  const phone = normalizeIraqiMobile(q);
  const isIt = (of: SQL) => sql`(${of}.name ilike ${`%${escapeLike(q)}%`}
    or ${of}.phone = ${phone} or ${of}.old_number = ${q})`;
  return sql`(${isIt(sql`${merchants}`)} or ${merchants.id} in (
    select old.merged_into from ${merchants} old
    where old.merged_into is not null and ${isIt(sql`old`)}))`;
}

const STATES: Record<(typeof MERCHANT_STATES)[number], SQL> = {
  active: eq(merchants.isActive, true),
  inactive: eq(merchants.isActive, false),
  trusted: isNotNull(merchants.trustReason),
  no_follow_up: isNotNull(merchants.noFollowUpReason),
};

export async function getMerchant(tx: Tx, id: number): Promise<Merchant> {
  const [row] = await selectMerchants(tx, eq(merchants.id, id));
  if (!row) throw notFound("التاجر");
  return row;
}

/** الحساب الباقي، ولو كان في فرع لا يراه من يفتح المكرر */
const mergedInto = (tx: Tx, id: number): Promise<MerchantFile["mergedInto"]> =>
  elevated(tx, async () => {
    const [into] = await tx
      .select({ id: merchants.id, name: merchants.name, phone: merchants.phone })
      .from(merchants)
      .where(
        sql`${merchants.id} = (select old.merged_into from ${merchants} old where old.id = ${id})`,
      );
    return into ?? null;
  });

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
    trustReason: m.trustReason,
    noFollowUpReason: m.noFollowUpReason,
  };
}

async function assertBranch(
  tx: Tx,
  actor: Actor,
  branchId: number | undefined,
  current?: { branchId: number },
): Promise<void> {
  if (branchId === undefined || branchId === current?.branchId) return;
  const [branch] = await tx.select().from(branches).where(eq(branches.id, branchId));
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

/** كل رقم من فهرسه، فلا يبطئ الملفَّ تاجرٌ له مئات آلاف الشحنات القديمة */
async function activityOf(tx: Tx, merchantId: number): Promise<MerchantFile["activity"]> {
  const isHis = eq(shipments.merchantId, merchantId);
  const count = (condition: SQL) => sql<number>`count(*) filter (where ${condition})::int`;
  const recent = onlyRow(
    await tx
      .select({
        sent: sql<number>`count(*)::int`,
        delivered: count(IS_DELIVERED),
        returned: count(sql`${shipments.status} = 'returned'`),
      })
      .from(shipments)
      .where(
        and(
          isHis,
          isNull(shipments.splitFromId),
          sql`${shipments.createdAt} > now() - interval '30 days'`,
        ),
      ),
  );
  const open = await tx.$count(shipments, and(isHis, IS_OPEN));
  const [last] = await tx
    .select({ at: shipments.createdAt })
    .from(shipments)
    .where(isHis)
    .orderBy(desc(shipments.createdAt))
    .limit(1);
  return { ...recent, open, lastShipmentAt: last?.at.toISOString() ?? null };
}

/**
 * دفعة الشريك تخرج من صندوق واحد، فمن يستلم عنهم حسابهم حيث حسابه: ينتقلون معه، ولا ينتقل
 * أحدهم وحده.
 */
async function movePaidThrough(tx: Tx, { id, payeeId }: typeof merchants.$inferSelect, to: number) {
  if (payeeId !== null) {
    throw invalidField("branchId", "مال هذا التاجر يستلمه شريكه، فحسابه في فرع الشريك");
  }
  const moved = await tx
    .update(merchants)
    .set({ branchId: to })
    .where(eq(merchants.payeeId, id))
    .returning({ id: merchants.id });
  return moved.length;
}

/** رقم التاجر هو رقم صاحب حسابه، فيُفحص كما تُفحص أرقام فريقه */
const ownerOf = (
  { fullName }: Actor,
  {
    id,
    name,
    phone,
    branchId,
  }: { id: number | null; name: string; phone: string; branchId: number },
) => ({ phone, fullName: name, merchantId: id, branchId, askedByName: fullName });

export class MerchantsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof merchantListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [merchantsInScope(actor), IS_NOT_CARRIER];
      // ما ضُم إلى غيره يُفتح من صفحة الباقي
      conditions.push(isNull(merchants.mergedInto));
      if (query.q) conditions.push(namedAs(query.q));
      if (query.status) conditions.push(STATES[query.status]);
      if (query.pending === "price_list") conditions.push(hasPendingPriceList);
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
      return {
        ...merchant,
        stores: await storesOf(tx, id),
        mergedInto: await mergedInto(tx, id),
        pendingPriceList: await pendingPriceList(tx, actor, merchant),
        activity: await activityOf(tx, id),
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

  /** andThen يكمل حساباً من نوع خاص في المعاملة نفسها */
  create(
    actor: Actor,
    input: z.output<typeof merchantCreateBody>,
    meta: RequestMeta,
    andThen?: (tx: Tx, id: number) => Promise<void>,
  ) {
    const run = async (tx: Tx) => {
      await assertBranch(tx, actor, input.branchId);
      await assertPhoneFree(tx, "merchant", ownerOf(actor, { id: null, ...input }));
      const row = onlyRow(await tx.insert(merchants).values(input).returning({ id: merchants.id }));
      await openOwnerAccount(tx, { id: row.id, ...input });
      await claimClash(tx, input.phone, row.id);
      const merchant = await getMerchant(tx, row.id);
      await writeAudit(tx, meta, {
        actor,
        action: "merchant.created",
        entity: { id: merchant.id, label: merchant.name },
        branchId: merchant.branchId,
        after: describeMerchant(merchant),
      });
      await andThen?.(tx, row.id);
      return { id: row.id };
    };
    return askOnClash(this.#db, () => this.#db.asActor(actor, run));
  }

  update(actor: Actor, id: number, input: z.output<typeof merchantUpdateBody>, meta: RequestMeta) {
    const run = async (tx: Tx) => {
      if (input.isActive === false) await lockMerchantMoney(tx, id);
      const [locked] = await tx.select().from(merchants).where(eq(merchants.id, id)).for("update");
      if (!locked) throw notFound("التاجر");
      await assertBranch(tx, actor, input.branchId, locked);
      if (locked.mergedInto !== null) {
        throw new AppError(409, "merged", "ضُم هذا الحساب إلى حساب آخر. عدّل الحساب الباقي");
      }
      const before = await getMerchant(tx, id);
      const isActive = input.isActive ?? locked.isActive;
      const stopReason = isActive ? null : (input.stopReason ?? locked.stopReason);
      if (!isActive && !stopReason) throw invalidField("stopReason", "اكتب سبب الإيقاف");
      if (!isActive && input.trustReason) {
        throw invalidField("trustReason", "المتوقف لا يكون موثوقاً");
      }
      if (input.phone !== undefined && input.phone !== before.phone) {
        await assertPhoneFree(tx, "merchant", ownerOf(actor, { ...before, phone: input.phone }));
        await moveOwnerPhone(tx, { id, phone: input.phone });
      }
      await tx
        .update(merchants)
        // من أُوقف لا يبقى موثوقاً، ويُكتب السبب من جديد إن عاد
        .set({ ...input, stopReason, ...(!isActive && { trustReason: null }) })
        .where(eq(merchants.id, id));
      if (input.isActive === false) {
        await pauseEarlyPay(tx, id, "merchant_stopped");
        await repayAll(tx, id);
      }
      const after = await getMerchant(tx, id);
      const isMoved = after.branchId !== before.branchId;
      if (isMoved && (await raisesOn(tx, before, after))) {
        throw invalidField(
          "branchId",
          "أسعار هذا الفرع أعلى. أعدّ للتاجر سعراً متفقاً عليه من الفرع الجديد أولاً",
        );
      }
      const diff = changes(describeMerchant(before), describeMerchant(after));
      if (!diff) return;
      const movedWithHim = isMoved ? await movePaidThrough(tx, locked, after.branchId) : 0;
      if (movedWithHim > 0) diff.after.partnerMerchants = movedWithHim;
      await writeAudit(tx, meta, {
        actor,
        action: "merchant.updated",
        entity: { id, label: after.name },
        branchId: after.branchId,
        ...diff,
      });
    };
    return askOnClash(this.#db, () => this.#db.asActor(actor, run));
  }
}
