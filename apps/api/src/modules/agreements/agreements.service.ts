/** الأسعار المتفق عليها: الإعداد والموافقة والإنهاء */
import {
  type AgreementCounts,
  type AgreementFile,
  type AgreementList,
  type agreementBody,
  type agreementEndBody,
  type agreementListQuery,
  type decisionBody,
  PRICE_NOTICE_DAYS,
} from "@dahab/shared";
import { and, eq, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import {
  agreementRates,
  agreements,
  merchants,
  priceListLinks,
  stores,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches, merchantsInScope } from "../../lib/scope.ts";
import { hasNotice } from "../prices/price-notice.ts";
import { endPrevious, impactOf, startOf } from "./agreement-effect.ts";
import { describeAgreement, rightsOn } from "./agreement-rules.ts";
import { proposedJustNow } from "./agreement-sent.ts";
import { getAgreement, selectAgreements } from "./agreement-view.ts";

const NOTICE = sql`make_interval(days => ${PRICE_NOTICE_DAYS})`;
const IS_ACTIVE = sql`(${agreements.status} = 'agreed' and ${agreements.startsAt} <= now()
  and (${agreements.endsAt} is null or ${agreements.endsAt} > now()))`;

const SHOWN: Record<z.output<typeof agreementListQuery>["show"], SQL | undefined> = {
  all: undefined,
  pending: eq(agreements.status, "pending"),
  ending: sql`${IS_ACTIVE} and ${agreements.endsAt} < now() + ${NOTICE}`,
  below_floor: sql`${IS_ACTIVE} and ${agreements.id} in (select agreements_below_floor())`,
};

/** التاجر يتبع فرعاً في نطاق المستخدم، وليس له متجر فيه فقط */
const isOwnMerchant = (actor: Actor) =>
  sql<boolean>`${inBranches(actor, merchants.branchId) ?? sql`true`}`;

export class AgreementsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(
    actor: Actor,
    query: z.output<typeof agreementListQuery>,
    size = PAGE,
  ): Promise<AgreementList> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await selectAgreements(
        tx,
        actor,
        and(
          SHOWN[query.show],
          query.merchantId ? eq(agreements.merchantId, query.merchantId) : undefined,
          query.cursor ? lt(agreements.id, query.cursor) : undefined,
        ),
        size,
      );
      return pageOf(rows, (agreement) => agreement.id, size);
    });
  }

  counts(actor: Actor): Promise<AgreementCounts> {
    return this.#db.asActor(actor, async (tx) => {
      const count = (condition: SQL | undefined) =>
        sql<number>`count(*) filter (where ${condition})::int`;
      const lists = tx
        .select({ n: sql<number>`count(*)::int` })
        .from(priceListLinks)
        .where(eq(priceListLinks.status, "pending"));
      return onlyRow(
        await tx
          .select({
            pending: count(SHOWN.pending),
            ending: count(SHOWN.ending),
            belowFloor: count(SHOWN.below_floor),
            pendingLists: sql<number>`(${lists})`,
          })
          .from(agreements)
          .innerJoin(merchants, eq(merchants.id, agreements.merchantId))
          .where(merchantsInScope(actor)),
      );
    });
  }

  file(actor: Actor, id: number): Promise<AgreementFile> {
    return this.#db.asActor(actor, async (tx) => {
      const { row, merchant } = await this.#load(tx, actor, id);
      const impact = row.impact ?? (await impactOf(tx, row));
      return {
        ...(await getAgreement(tx, actor, id)),
        impact,
        can: rightsOn(actor, row, merchant.branchId, impact),
      };
    });
  }

  propose(actor: Actor, input: z.output<typeof agreementBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const { rates, startsAt, endsAt, ...fields } = input;
      const period = {
        startsAt: startsAt === null ? null : new Date(startsAt),
        endsAt: endsAt === null ? null : new Date(endsAt),
      };
      const now = new Date();
      if (period.startsAt !== null && period.startsAt < now) {
        throw invalidField("startsAt", "تاريخ البداية لا يكون في الماضي");
      }
      if (period.endsAt !== null && period.endsAt <= (period.startsAt ?? now)) {
        throw invalidField("endsAt", "النهاية بعد البداية");
      }
      const branchId = await this.#assertTargets(tx, actor, input);
      const before = await proposedJustNow(tx, actor, { ...fields, ...period }, rates);
      if (before !== null) return { id: before };
      const { id } = onlyRow(
        await tx
          .insert(agreements)
          .values({
            ...fields,
            ...period,
            preparedBy: actor.id,
            preparedByName: actor.fullName,
          })
          .returning({ id: agreements.id }),
      );
      await tx.insert(agreementRates).values(rates.map((rate) => ({ ...rate, agreementId: id })));
      const agreement = await getAgreement(tx, actor, id);
      await writeAudit(tx, meta, {
        actor,
        action: "agreement.proposed",
        entity: { id, label: agreement.storeName ?? agreement.merchantName },
        branchId,
        after: describeAgreement(agreement),
      });
      return { id };
    });
  }

  decide(
    actor: Actor,
    id: number,
    { approve, note }: z.output<typeof decisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const { row, merchant, logBranchId } = await this.#load(tx, actor, id, "update");
      if (row.status !== "pending") {
        throw new AppError(409, "already_decided", "سبق البت في هذا الاتفاق");
      }
      const impact = await impactOf(tx, row);
      const rights = rightsOn(actor, row, merchant.branchId, impact);
      if (approve && !rights.approve) {
        throw forbidden(
          actor.id === row.preparedBy
            ? "من أعدّ الاتفاق لا يوافق عليه"
            : "هذا الاتفاق توافق عليه الإدارة العامة",
        );
      }
      if (!approve && !rights.reject) throw forbidden();
      if (!approve && note === null) throw invalidField("note", "اكتب سبب الرفض");

      const now = new Date();
      if (approve && row.endsAt !== null && row.endsAt <= now) {
        throw new AppError(409, "expired", "انتهت مدة الاتفاق قبل الموافقة عليه");
      }
      // الرفع لا يسري حتى يقبله التاجر. قبوله من تطبيقه أو برمز يصل هاتفه، ولا يقبل موظف نيابة عنه
      const waitsForMerchant = impact.raisedAreas > 0 || impact.raisesReturnFee;
      const starts = approve && !waitsForMerchant;
      const startsAt = starts ? startOf(row, now) : row.startsAt;
      if (starts) await endPrevious(tx, row, startOf(row, now));
      await tx
        .update(agreements)
        .set({
          status: approve ? (waitsForMerchant ? "awaiting_merchant" : "agreed") : "rejected",
          startsAt,
          decidedBy: actor.id,
          decidedByName: actor.fullName,
          decidedAt: now,
          decisionNote: note,
          impact,
        })
        .where(eq(agreements.id, id));
      const agreement = await getAgreement(tx, actor, id);
      await writeAudit(tx, meta, {
        actor,
        action: approve ? "agreement.approved" : "agreement.rejected",
        entity: { id, label: agreement.storeName ?? agreement.merchantName },
        branchId: logBranchId,
        after: approve ? { ...describeAgreement(agreement), waitsForMerchant, note } : { note },
      });
    });
  }

  /** المحدد بمدة ينتهي في موعده، ولا تقطعه الشركة */
  end(
    actor: Actor,
    id: number,
    input: z.output<typeof agreementEndBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const { row, merchant } = await this.#load(tx, actor, id, "update");
      if (row.status !== "agreed" || row.endsAt !== null) {
        throw new AppError(409, "fixed_term", "الاتفاق المحدد بمدة ينتهي في موعده");
      }
      if (!rightsOn(actor, row, merchant.branchId, await impactOf(tx, row)).end) throw forbidden();
      const endsAt = new Date(input.endsAt);
      if (!hasNotice(endsAt)) {
        throw invalidField("endsAt", `يلزم إشعار التاجر قبل ${PRICE_NOTICE_DAYS} يوماً`);
      }
      await tx.update(agreements).set({ endsAt }).where(eq(agreements.id, id));
      const agreement = await getAgreement(tx, actor, id);
      await writeAudit(tx, meta, {
        actor,
        action: "agreement.ended",
        entity: { id, label: agreement.storeName ?? agreement.merchantName },
        branchId: merchant.branchId,
        after: { endsAt: agreement.endsAt, reason: input.reason },
      });
    });
  }

  async #load(tx: Tx, actor: Actor, id: number, lock?: "update") {
    const query = tx
      .select({
        row: agreements,
        merchant: merchants,
        // من أعدّ سعراً لمتجر تاجر من فرع آخر يكتب في سجل فرع المتجر
        logBranchId: sql<number>`case when ${isOwnMerchant(actor)} then ${merchants.branchId}
          else ${stores.branchId} end`,
      })
      .from(agreements)
      .innerJoin(merchants, eq(merchants.id, agreements.merchantId))
      .leftJoin(stores, eq(stores.id, agreements.storeId))
      .where(and(eq(agreements.id, id), merchantsInScope(actor)));
    const [found] = await (lock ? query.for(lock, { of: agreements }) : query);
    if (!found) throw notFound("الاتفاق");
    return found;
  }

  /** يرجع الفرع الذي يُكتب الاتفاق في سجله */
  async #assertTargets(tx: Tx, actor: Actor, input: z.output<typeof agreementBody>) {
    const [merchant] = await tx
      .select({ id: merchants.id, branchId: merchants.branchId, isOwn: isOwnMerchant(actor) })
      .from(merchants)
      .where(and(eq(merchants.id, input.merchantId), merchantsInScope(actor)));
    if (!merchant) throw invalidField("merchantId", "التاجر غير موجود");
    let { branchId } = merchant;
    if (input.storeId !== null) {
      const inScope = inBranches(actor, stores.branchId) ?? sql`true`;
      const [store] = await tx
        .select({ branchId: stores.branchId, isOurs: sql<boolean>`${inScope}` })
        .from(stores)
        .where(and(eq(stores.id, input.storeId), eq(stores.merchantId, merchant.id)));
      if (!store) throw invalidField("storeId", "المتجر غير موجود");
      if (!merchant.isOwn && !store.isOurs) throw invalidField("storeId", "المتجر في فرع آخر");
      if (!merchant.isOwn) branchId = store.branchId;
    } else if (!merchant.isOwn) {
      throw invalidField("storeId", "التاجر يتبع فرعاً آخر. اختر متجره الذي في فرعك");
    }
    const known = async (table: SQL, ids: (number | null)[]): Promise<boolean> => {
      const wanted = [...new Set(ids)].filter((id) => id !== null);
      const { rowCount } = await tx.execute(
        sql`select 1 from ${table} where id = any (${sql.param(wanted)}::int[])`,
      );
      return rowCount === wanted.length;
    };
    const areaIds = input.rates.map((rate) => rate.areaId);
    if (!(await known(sql`areas`, areaIds))) {
      throw invalidField("rates", "إحدى المناطق غير موجودة");
    }
    // دليل الفروع يشمل فروعاً خارج نطاق المستخدم، فمتجر التاجر قد يكون في أحدها
    const originIds = input.rates.map((rate) => rate.originBranchId);
    if (!(await known(sql`branch_directory`, originIds))) {
      throw invalidField("rates", "أحد الفروع غير موجود");
    }
    return branchId;
  }
}
