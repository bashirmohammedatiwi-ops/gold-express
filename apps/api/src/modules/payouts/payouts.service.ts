/** دفعة التاجر من الطلب إلى الاستلام. كل خطوة يفحصها actionsFor، والمال لا يخرج إلا من صندوق فيه ما يكفي */
import {
  type AuditAction,
  boxLine,
  can,
  type Line,
  nextWorkDay,
  PAYOUT_VIEWS,
  type PayoutAction,
  type PayoutDetail,
  type payoutCreateBody,
  type payoutListQuery,
  type payoutRejectBody,
} from "@dahab/shared";
import { and, asc, desc, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDues, merchants, payouts } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { boxTooSmall, lockBox, postEntry } from "../../lib/ledger.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { repayFromShipments } from "../advances/repay.ts";
import { courierAt } from "../shipments/operations.service.ts";
import { lockMerchantMoney, PAYOUT_IS_OPEN, pick, readyOf, release, reserve } from "./dues.ts";
import { dropEarlyIfPaused, fitToCeiling } from "./early-dues.ts";
import { actionsFor, isAboveLimit, type PayoutRow } from "./payout-rules.ts";
import { limitsOf, toPayout, viewPayout } from "./payout-view.ts";

const NOT_NOW: Record<PayoutAction, string> = {
  review: "لا تنتظر مراجعتك",
  approve: "لا يوافق من أعدّ الدفعة أو راجعها، وفوق الحد توافق جهة أعلى من الفرع",
  reject: "لا تُرفض الآن",
  hand_over: "ليست جاهزة لتسليمها من الفرع",
  send: "ليست جاهزة للإرسال",
  confirm: "يؤكد وصولها غير من أخرجها أو حملها",
  bring_back: "لم تخرج من الصندوق",
  cancel: "لا تُلغى الآن",
};

export class PayoutsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** ما ينتظر عملاً من الأقدم، فهو الأقرب موعداً. والسجل من الأحدث */
  list(actor: Actor, query: z.output<typeof payoutListQuery>, size = PAGE) {
    const isWaiting = query.view !== undefined && query.view !== "done";
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ row: payouts, branchName: branchNameOf(payouts.branchId) })
        .from(payouts)
        .where(
          and(
            inBranches(actor, payouts.branchId),
            query.branchId ? eq(payouts.branchId, query.branchId) : undefined,
            query.merchantId ? eq(payouts.merchantId, query.merchantId) : undefined,
            query.view ? inArray(payouts.status, [...PAYOUT_VIEWS[query.view]]) : undefined,
            query.cursor ? (isWaiting ? gt : lt)(payouts.id, query.cursor) : undefined,
          ),
        )
        .orderBy(isWaiting ? asc(payouts.id) : desc(payouts.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ row }) => row.id, size);
      const limits = await limitsOf(
        tx,
        page.items.map(({ row }) => row.branchId),
      );
      return {
        ...page,
        items: page.items.map((item) => toPayout(actor, item, limits.get(item.row.branchId) ?? 0)),
      };
    });
  }

  counts(actor: Actor, branchId: number | undefined) {
    return this.#db.asActor(actor, async (tx) => {
      const inView = (view: "review" | "approve" | "hand") =>
        sql<number>`count(*) filter (where ${inArray(payouts.status, [...PAYOUT_VIEWS[view]])})::int`;
      return onlyRow(
        await tx
          .select({ review: inView("review"), approve: inView("approve"), hand: inView("hand") })
          .from(payouts)
          .where(
            and(
              inBranches(actor, payouts.branchId),
              branchId ? eq(payouts.branchId, branchId) : undefined,
            ),
          ),
      );
    });
  }

  get(actor: Actor, id: number): Promise<PayoutDetail> {
    return this.#db.asActor(actor, (tx) => viewPayout(tx, actor, id));
  }

  /** ما يعدّه المحاسب راجعه بنفسه. وما يسجله غيره طلباً من التاجر ينتظر المحاسب */
  create(actor: Actor, input: z.output<typeof payoutCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [merchant] = await tx
        .select()
        .from(merchants)
        .where(and(eq(merchants.id, input.merchantId), inBranches(actor, merchants.branchId)));
      if (!merchant) throw notFound("التاجر");
      await lockMerchantMoney(tx, merchant.id);
      const { rules, calendar, today } = await workplaceOf(tx, merchant.branchId);
      await assertNoneOpen(tx, merchant.id);
      await repayFromShipments(tx, merchant.id);
      const picked = pick(await readyOf(tx, merchant.id), input.amount);
      if (picked.total <= 0) throw nothingToPay(picked.smallest);
      if (picked.total < rules.payoutMinimum && merchant.isActive) {
        throw new AppError(409, "below_minimum", "المبلغ أقل من أقل دفعة مسموحة");
      }
      const isReviewed = can(actor, "payouts.prepare");
      const row = await elevated(tx, async () =>
        onlyRow(
          await tx
            .insert(payouts)
            .values({
              merchantId: merchant.id,
              merchantName: merchant.name,
              branchId: merchant.branchId,
              status: isReviewed ? "reviewed" : "requested",
              method: input.method,
              amount: picked.total,
              lineCount: picked.ids.length,
              dueAt: sql`((${nextWorkDay(today, calendar)}::date
                + (now() at time zone 'Asia/Baghdad')::time) at time zone 'Asia/Baghdad')`,
              preparedBy: actor.id,
              preparedByName: actor.fullName,
            })
            .returning(),
        ),
      );
      await reserve(tx, row.id, picked.ids);
      await log(tx, actor, meta, "payout.requested", row, { amount: row.amount });
      return viewPayout(tx, actor, row.id);
    });
  }

  review(actor: Actor, id: number, meta: RequestMeta): Promise<PayoutDetail> {
    return this.#step(actor, id, "review", async (tx, row) => {
      await save(tx, id, {
        status: "reviewed",
        reviewedBy: actor.id,
        reviewedByName: actor.fullName,
      });
      await log(tx, actor, meta, "payout.reviewed", row, { amount: row.amount });
    });
  }

  approve(actor: Actor, id: number, meta: RequestMeta): Promise<PayoutDetail> {
    return this.#step(actor, id, "approve", async (tx, seen, limit) => {
      await fitToCeiling(tx, seen);
      const row = onlyRow(await tx.select().from(payouts).where(eq(payouts.id, id)));
      if (row.status === "cancelled") return;
      const isFirstOfTwo = isAboveLimit(row, limit) && row.firstApprovedBy === null;
      await save(
        tx,
        id,
        isFirstOfTwo
          ? { firstApprovedBy: actor.id, firstApprovedByName: actor.fullName }
          : {
              status: "approved",
              approvedBy: actor.id,
              approvedByName: actor.fullName,
              approvedAt: new Date(),
            },
      );
      await log(tx, actor, meta, "payout.approved", row, { amount: row.amount });
    });
  }

  reject(
    actor: Actor,
    id: number,
    { refusal, note }: z.output<typeof payoutRejectBody>,
    meta: RequestMeta,
  ): Promise<PayoutDetail> {
    return this.#step(actor, id, "reject", async (tx, row) => {
      await release(tx, id);
      await save(tx, id, { status: "rejected", refusal, note, endedAt: new Date() });
      await log(tx, actor, meta, "payout.rejected", row, { reason: refusal, note });
    });
  }

  cancel(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<PayoutDetail> {
    return this.#step(actor, id, "cancel", async (tx, row) => {
      await release(tx, id);
      await save(tx, id, { status: "cancelled", note, endedAt: new Date() });
      await log(tx, actor, meta, "payout.cancelled", row, { note });
    });
  }

  /** التاجر أمام المحاسب، فيُدفع له ويُغلق في خطوة واحدة */
  handOver(actor: Actor, id: number, receiverName: string, meta: RequestMeta) {
    return this.#step(actor, id, "hand_over", async (tx, row) => {
      await assertInBox(tx, actor, row);
      await this.#settle(tx, actor, row, receiverName, boxOf(actor, row), {
        paidBy: actor.id,
        paidByName: actor.fullName,
      });
      await log(tx, actor, meta, "payout.paid", row, {
        amount: row.amount,
        receiver: receiverName,
      });
    });
  }

  /** يخرج النقد من الصندوق باسم من يحمله، منفصلاً عن نقد شحناته */
  send(actor: Actor, id: number, carrierId: string, meta: RequestMeta): Promise<PayoutDetail> {
    return this.#step(actor, id, "send", async (tx, row) => {
      const carrier = await courierAt(tx, carrierId, row.branchId);
      await assertInBox(tx, actor, row);
      const now = new Date();
      await postEntry(tx, {
        kind: "payout_out",
        at: now,
        branchId: row.branchId,
        actor,
        documentId: id,
        lines: [
          { account: "cash_in_transit", userId: carrier.id, change: row.amount },
          boxLine(boxOf(actor, row), -row.amount),
        ],
      });
      await save(tx, id, {
        status: "out",
        outAt: now,
        paidBy: actor.id,
        paidByName: actor.fullName,
        carrierId: carrier.id,
        carrierName: carrier.fullName,
      });
      await log(tx, actor, meta, "payout.sent", row, {
        amount: row.amount,
        carrier: carrier.fullName,
      });
    });
  }

  confirm(actor: Actor, id: number, receiverName: string, meta: RequestMeta) {
    return this.#step(actor, id, "confirm", async (tx, row) => {
      await this.#settle(tx, actor, row, receiverName, null, {});
      await log(tx, actor, meta, "payout.paid", row, {
        amount: row.amount,
        receiver: receiverName,
      });
    });
  }

  /** لم يجد التاجر. يعود المبلغ إلى صندوق من استلمه، والدفعة جاهزة كما كانت */
  bringBack(actor: Actor, id: number, note: string, meta: RequestMeta): Promise<PayoutDetail> {
    return this.#step(actor, id, "bring_back", async (tx, row) => {
      await postEntry(tx, {
        kind: "payout_back",
        at: new Date(),
        branchId: row.branchId,
        actor,
        documentId: id,
        note,
        lines: [
          boxLine(boxOf(actor, row), row.amount),
          { account: "cash_in_transit", userId: carrierOf(row), change: -row.amount },
        ],
      });
      await save(tx, id, {
        status: "approved",
        outAt: null,
        paidBy: null,
        paidByName: null,
        carrierId: null,
        carrierName: null,
        note,
      });
      await dropEarlyIfPaused(tx, row.merchantId);
      await log(tx, actor, meta, "payout.returned", row, { amount: row.amount, note });
    });
  }

  /** ينقص مستحق التاجر، من الصندوق أو ممن كان يحمل المبلغ */
  async #settle(
    tx: Tx,
    actor: Actor,
    row: PayoutRow,
    receiverName: string,
    box: ReturnType<typeof boxOf> | null,
    values: Partial<typeof payouts.$inferInsert>,
  ): Promise<void> {
    const now = new Date();
    const from: Line = box
      ? boxLine(box, -row.amount)
      : { account: "cash_in_transit", userId: carrierOf(row), change: -row.amount };
    await postEntry(tx, {
      kind: "payout",
      at: now,
      branchId: row.branchId,
      actor,
      documentId: row.id,
      lines: [{ account: "merchant_due", merchantId: row.merchantId, change: -row.amount }, from],
    });
    await elevated(tx, () =>
      tx.update(merchantDues).set({ paidAt: now }).where(eq(merchantDues.payoutId, row.id)),
    );
    await save(tx, row.id, { ...values, status: "paid", paidAt: now, endedAt: now, receiverName });
  }

  /** القفل على مال التاجر، ثم فحص الحق في الخطوة، ثم تنفيذها */
  #step(
    actor: Actor,
    id: number,
    action: PayoutAction,
    run: (tx: Tx, row: PayoutRow, limit: number) => Promise<void>,
  ): Promise<PayoutDetail> {
    return this.#db.asActor(actor, async (tx) => {
      const here = and(eq(payouts.id, id), inBranches(actor, payouts.branchId));
      const [seen] = await tx.select().from(payouts).where(here);
      if (!seen) throw notFound("الدفعة");
      await lockMerchantMoney(tx, seen.merchantId);
      const row = onlyRow(await tx.select().from(payouts).where(here));
      const limit = (await workplaceOf(tx, row.branchId)).rules.payoutLimit;
      if (!actionsFor(actor, row, limit).includes(action)) throw forbidden(NOT_NOW[action]);
      await run(tx, row, limit);
      return viewPayout(tx, actor, id);
    });
  }
}

const boxOf = (actor: Actor, row: PayoutRow) => ({ branchId: row.branchId, userId: actor.id });

function carrierOf(row: PayoutRow): string {
  if (row.carrierId === null) throw new Error(`payout ${row.id} is out with no carrier`);
  return row.carrierId;
}

async function assertInBox(tx: Tx, actor: Actor, row: PayoutRow): Promise<void> {
  if ((await lockBox(tx, boxOf(actor, row))) < row.amount) throw boxTooSmall();
}

async function assertNoneOpen(tx: Tx, merchantId: number): Promise<void> {
  const [open] = await elevated(tx, () =>
    tx
      .select({ id: payouts.id })
      .from(payouts)
      .where(and(eq(payouts.merchantId, merchantId), PAYOUT_IS_OPEN)),
  );
  if (open) throw new AppError(409, "payout_open", `للتاجر دفعة لم تنتهِ، رقمها ${open.id}`);
}

const nothingToPay = (smallest: number) =>
  smallest > 0
    ? new AppError(409, "amount_too_small", `أقل مبلغ ممكن ${smallest.toLocaleString("en")} د.ع`)
    : new AppError(409, "nothing_ready", "لا مال جاهز لهذا التاجر الآن");

const save = (tx: Tx, id: number, values: Partial<typeof payouts.$inferInsert>) =>
  elevated(tx, () => tx.update(payouts).set(values).where(eq(payouts.id, id)));

const log = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  action: AuditAction,
  row: PayoutRow,
  after: Record<string, unknown>,
) =>
  writeAudit(tx, meta, {
    actor,
    action,
    entity: { id: row.id, label: row.merchantName },
    branchId: row.branchId,
    after,
  });
