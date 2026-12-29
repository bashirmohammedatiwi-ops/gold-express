/** الشريك في بوابته: من تجاره، ثم طلبات واحد منهم وماله كما يراها نظامه باسمه */
import {
  isShipmentNumber,
  memberCan,
  type merchantOrdersQuery,
  normalizeIraqiMobile,
  type OwnDueList,
  type OwnMerchant,
  type OwnMerchantFile,
  type OwnMerchantList,
  type OwnMerchantView,
  type OwnShipment,
  type OwnShipmentList,
  type ownDueListQuery,
  type ownMerchantListQuery,
  type PartnerLinkStatus,
  type PartnerOverview,
  toLatinDigits,
} from "@dahab/shared";
import { and, desc, eq, ilike, inArray, lt, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  merchantDues,
  merchants,
  partnerCommissions,
  partnerLinks,
  shipments,
} from "../../db/schema/index.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { escapeLike, IS_OPEN } from "../../lib/scope.ts";
import type { OwnMoneyService } from "../merchant-money/own-money.service.ts";
import type { OwnShipmentsReader } from "../merchant-shipments/own-shipments.reader.ts";
import { UNPAID } from "../payouts/dues.ts";
import { actFor, seesAll } from "./act-for.ts";
import { commissionMonths, commissionsOf, toTerms } from "./commissions.service.ts";
import { activePartner } from "./partner-links.ts";

type LinkRow = typeof partnerLinks.$inferSelect;
type Orders = Omit<z.output<typeof merchantOrdersQuery>, "cursor"> & {
  cursor?: number | undefined;
};

const IN_VIEW: Record<OwnMerchantView, readonly PartnerLinkStatus[]> = {
  active: ["active"],
  waiting: ["waiting"],
  past: ["refused", "ended"],
};

/** ما يفعله التاجر أو نظام الشريك بالطلب ليس من هذه الشاشات، وصوره تُفتح من حساب صاحبها */
const READ_ONLY = {
  channelId: null,
  channelName: null,
  ...{ mayEdit: false, mayPrint: false, mayReport: false, mayPhoto: false },
  ...{ next: null, options: [], customerText: null, photos: [] },
} satisfies Partial<OwnShipment>;

export class PartnerPortal {
  readonly #db: Db;
  readonly #orders: OwnShipmentsReader;
  readonly #money: OwnMoneyService;

  constructor(db: Db, orders: OwnShipmentsReader, money: OwnMoneyService) {
    this.#db = db;
    this.#orders = orders;
    this.#money = money;
  }

  overview(member: Member): Promise<PartnerOverview> {
    return this.#asPartner(member, async (tx) => {
      const isMine = eq(partnerLinks.partnerId, member.merchantId);
      const count = (view: OwnMerchantView) =>
        sql<number>`(count(*) filter (where ${inArray(partnerLinks.status, [...IN_VIEW[view]])}))::int`;
      const counts = onlyRow(
        await tx
          .select({ active: count("active"), waiting: count("waiting"), past: count("past") })
          .from(partnerLinks)
          .where(isMine),
      );
      return { ...counts, commission: await commissionSeen(tx, member) };
    });
  }

  merchants(
    member: Member,
    { view, q, cursor }: Partial<z.output<typeof ownMerchantListQuery>>,
    size = PAGE,
  ): Promise<OwnMerchantList> {
    return this.#asPartner(member, async (tx) => {
      const rows = await tx
        .select()
        .from(partnerLinks)
        .where(
          and(
            eq(partnerLinks.partnerId, member.merchantId),
            q ? await found(tx, q) : inArray(partnerLinks.status, [...IN_VIEW[view ?? "active"]]),
            cursor === undefined ? undefined : lt(partnerLinks.id, cursor),
          ),
        )
        .orderBy(desc(partnerLinks.id))
        .limit(size + 1);
      const { items, nextCursor } = pageOf(rows, ({ id }) => id, size);
      return { items: await withSums(tx, member, items), nextCursor };
    });
  }

  async merchant(member: Member, merchantId: number): Promise<OwnMerchantFile> {
    const acting = await actFor(this.#db, member, merchantId);
    const merchant = await this.#asPartner(member, async (tx) => {
      const [link] = await tx
        .select()
        .from(partnerLinks)
        .where(
          and(
            eq(partnerLinks.partnerId, member.merchantId),
            eq(partnerLinks.merchantId, merchantId),
            eq(partnerLinks.status, "active"),
          ),
        );
      const [seen] = await withSums(tx, member, link ? [link] : []);
      if (!seen) throw notFound("التاجر");
      return { ...seen, merchantId };
    });
    return {
      merchant,
      counts: memberCan(member, "shipments.read") ? await this.#orders.counts(acting) : null,
      money: memberCan(member, "money.use") ? await this.#money.get(acting) : null,
    };
  }

  async orders(
    member: Member,
    merchantId: number,
    query: Orders,
    size = PAGE,
  ): Promise<OwnShipmentList> {
    return this.#orders.list(await actFor(this.#db, member, merchantId), query, size);
  }

  async order(member: Member, merchantId: number, number: string): Promise<OwnShipment> {
    const order = await this.#orders.get(await actFor(this.#db, member, merchantId), number);
    return { ...order, ...READ_ONLY };
  }

  async dues(
    member: Member,
    merchantId: number,
    query: z.output<typeof ownDueListQuery>,
    size = PAGE,
  ): Promise<OwnDueList> {
    return this.#money.dues(await actFor(this.#db, member, merchantId), query, size);
  }

  #asPartner<T>(member: Member, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#db.asMember(member, async (tx) => {
      if (!seesAll(member) || !(await activePartner(tx, member.merchantId))) {
        throw new AppError(403, "not_a_partner", "هذا الحساب ليس حساب شريك");
      }
      return run(tx);
    });
  }
}

async function commissionSeen(tx: Tx, member: Member): Promise<PartnerOverview["commission"]> {
  if (!memberCan(member, "money.use")) return null;
  const isAgreed = eq(partnerCommissions.status, "agreed");
  const rows = await commissionsOf(tx, member.merchantId, isAgreed);
  return {
    terms: rows.map(toTerms),
    months: await elevated(tx, () => commissionMonths(tx, member.merchantId)),
  };
}

/** رقم طلب لأحد تجاره، أو هاتف صاحبه، أو بعض اسمه أو رقمه عنده */
async function found(tx: Tx, q: string): Promise<SQL | undefined> {
  const text = toLatinDigits(q).trim();
  const compact = text.replace(/[\s-]/g, "");
  const isLinked = eq(partnerLinks.status, "active");
  if (isShipmentNumber(compact)) {
    const [order] = await elevated(tx, () =>
      tx
        .select({ merchantId: shipments.merchantId })
        .from(shipments)
        .where(eq(shipments.number, compact)),
    );
    return and(isLinked, eq(partnerLinks.merchantId, order?.merchantId ?? 0));
  }
  const phone = normalizeIraqiMobile(q);
  if (phone) {
    const [owner] = await elevated(tx, () =>
      tx.select({ id: merchants.id }).from(merchants).where(eq(merchants.phone, phone)),
    );
    // هو كتب هذا الهاتف حين أضافه، فلا يعرف من البحث جديداً ولو لم يوافق صاحبه بعد
    return eq(partnerLinks.merchantId, owner?.id ?? 0);
  }
  const part = `%${escapeLike(text)}%`;
  return or(ilike(partnerLinks.name, part), ilike(partnerLinks.reference, part));
}

/** أعداد من يعمل معه في هذه الصفحة وحدها. القاعدة لا تريه صفوفهم، فتُجمع بصلاحية النظام */
async function withSums(tx: Tx, member: Member, links: LinkRow[]): Promise<OwnMerchant[]> {
  const ids = links.flatMap(({ status, merchantId }) => (status === "active" ? [merchantId] : []));
  const seesOrders = memberCan(member, "shipments.read");
  const seesMoney = memberCan(member, "money.use");
  const sums = await elevated(tx, async () => {
    const running = await tx
      .select({ id: shipments.merchantId, value: sql<number>`count(*)::int` })
      .from(shipments)
      .where(and(inArray(shipments.merchantId, ids), IS_OPEN))
      .groupBy(shipments.merchantId);
    const due = await tx
      .select({
        id: merchantDues.merchantId,
        value: sql<number>`sum(${merchantDues.amount})`.mapWith(Number),
      })
      .from(merchantDues)
      .where(and(inArray(merchantDues.merchantId, ids), UNPAID))
      .groupBy(merchantDues.merchantId);
    const paid = await tx
      .select({ id: merchants.id, payeeId: merchants.payeeId })
      .from(merchants)
      .where(inArray(merchants.id, ids));
    const mapOf = (rows: { id: number; value: number }[]) =>
      new Map(rows.map(({ id, value }) => [id, value]));
    return {
      running: mapOf(running),
      due: mapOf(due),
      toPartner: new Set(
        paid.filter(({ payeeId }) => payeeId === member.merchantId).map(({ id }) => id),
      ),
    };
  });
  return links.map(({ id, merchantId, name, reference, status, askedAt }) => {
    const isActive = status === "active";
    return {
      ...{ id, name, reference, status, askedAt: askedAt.toISOString() },
      merchantId: isActive ? merchantId : null,
      isPaidToPartner: sums.toPartner.has(merchantId),
      running: isActive && seesOrders ? (sums.running.get(merchantId) ?? 0) : null,
      due: isActive && seesMoney ? (sums.due.get(merchantId) ?? 0) : null,
    };
  });
}
