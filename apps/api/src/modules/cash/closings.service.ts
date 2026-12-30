/**
 * إقفال نقد المندوب: يعدّ المحاسب ثم يظهر المطلوب.
 * إذا تطابقا أُقفل في اللحظة نفسها. وإذا بقي فرق يجيب المندوب، أو يحضر المشرف، ثم يُقفل وتُفتح قضية بالفرق.
 */
import {
  type CashClosing,
  type ClosingAnswer,
  type ClosingRow,
  type CourierCountInput,
  type closingListQuery,
  totalOf,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { cashClosings, cashCounts } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { countsCouriers } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { lockCourier } from "../courier-days/held.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { endClosing, openClosing, startClosing } from "./closing-steps.ts";
import {
  answerUntil,
  type ClosingRecord,
  canCount,
  countsOf,
  expectedOf,
  isWitness,
  lastOf,
  viewClosing,
} from "./closing-view.ts";
import { oldSystemAnswer } from "./counting.ts";

const changed = () =>
  new AppError(409, "count_changed", "تغيّر محضر العدّ. راجع آخر عدّ وجواب المندوب قبل المتابعة.");
type Review = CourierCountInput["review"];
function checkReview(review: Review, closing: ClosingRecord, length: number) {
  if (review === undefined) return;
  if (
    review === null
      ? length !== 0
      : review.id !== closing.id || review.counts !== length || review.answer !== closing.answer
  )
    throw changed();
}

export class ClosingsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor, id: number): Promise<CashClosing> {
    return this.#db.asActor(actor, (tx) => viewClosing(tx, actor, id));
  }

  list(actor: Actor, query: z.output<typeof closingListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ closing: cashClosings, branchName: branchNameOf(cashClosings.branchId) })
        .from(cashClosings)
        .where(
          and(
            isNotNull(cashClosings.closedAt),
            inBranches(actor, cashClosings.branchId),
            query.branchId ? eq(cashClosings.branchId, query.branchId) : undefined,
            query.courierId ? eq(cashClosings.courierId, query.courierId) : undefined,
            query.differs
              ? sql`${cashClosings.counted} <> ${cashClosings.owed} - ${cashClosings.commission}`
              : undefined,
            ...onDays(cashClosings.closedAt, query.closedFrom, query.closedTo),
            query.cursor ? lt(cashClosings.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(cashClosings.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ closing }) => closing.id, size);
      return { ...page, items: page.items.map(toRow) };
    });
  }

  /** أول عدّ يبدأ الإقفال، والثاني إعادته */
  count(
    actor: Actor,
    courierId: string,
    input: CourierCountInput,
    meta: RequestMeta,
  ): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.id === courierId) throw forbidden("لا يعدّ المندوب نقد نفسه");
      if (!countsCouriers(actor)) throw forbidden("نقد المندوب يعدّه محاسب فرعه أمامه");
      const courier = await lockCourier(tx, courierId);
      const open = await openClosing(tx, courierId);
      // القفل يسبق المقارنة حتى لا يتحول إرسال العد الأول مرتين إلى إعادة عد.
      if (input.review !== undefined && (input.review?.id ?? null) !== (open?.id ?? null))
        throw changed();
      const closing = open ?? (await startClosing(tx, actor, courier));
      return this.#addCount(tx, actor, closing, input, meta);
    });
  }

  /** المشرف يعدّ أمام الاثنين، ويُعتمد عدّه */
  countAsWitness(
    actor: Actor,
    id: number,
    input: CourierCountInput,
    meta: RequestMeta,
  ): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) =>
      this.#addCount(tx, actor, await lockClosing(tx, actor, id), input, meta),
    );
  }

  answer(actor: Actor, id: number, answer: ClosingAnswer, meta: RequestMeta): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) => {
      const closing = await lockClosing(tx, actor, id);
      if (closing.courierId !== actor.id) throw forbidden("الجواب للمندوب نفسه");
      if (closing.answer !== null) throw new AppError(409, "answered", "سُجل جوابك");
      const now = new Date();
      await elevated(tx, () =>
        tx.update(cashClosings).set({ answer, answeredAt: now }).where(eq(cashClosings.id, id)),
      );
      if (answer === "agreed") {
        const counted = lastOf(await countsOf(tx, id)).total;
        await endClosing(tx, actor, closing, { counted, witness: null, note: null }, meta);
      }
      return viewClosing(tx, actor, id);
    });
  }

  /** لم يجب المندوب، أو بقي معترضاً بعد إعادة العدّ. يُقفل بحضور المشرف وباسمه */
  witness(
    actor: Actor,
    id: number,
    note: string | null,
    meta: RequestMeta,
    review?: NonNullable<Review>,
  ): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) => {
      const closing = await lockClosing(tx, actor, id);
      if (!isWitness(actor, closing)) throw forbidden("يحضر الاستلام مشرف غير المحاسب والمندوب");
      const counts = await countsOf(tx, id);
      checkReview(review, closing, counts.length);
      const last = lastOf(counts);
      if (closing.answer === "recount" && counts.length === 1) {
        throw new AppError(409, "needs_recount", "طلب المندوب إعادة العدّ. أعيدوه أولاً");
      }
      const { rules } = await workplaceOf(tx, closing.branchId);
      const isEarly =
        closing.answer === null && new Date() < answerUntil(last, rules.cashAnswerMinutes);
      if (isEarly && !note) throw invalidField("note", "اكتب لماذا لم تنتظروا جوابه");
      await endClosing(tx, actor, closing, { counted: last.total, witness: actor, note }, meta);
      return viewClosing(tx, actor, id);
    });
  }

  async #addCount(
    tx: Tx,
    actor: Actor,
    closing: ClosingRecord,
    { notes, oldSystem, review }: CourierCountInput,
    meta: RequestMeta,
  ): Promise<CashClosing> {
    const counts = await countsOf(tx, closing.id);
    checkReview(review, closing, counts.length);
    if (!canCount(actor, closing, counts)) {
      throw new AppError(409, "no_more_counts", "أُعيد العدّ مرة. يعدّ المشرف الآن");
    }
    const total = totalOf(notes);
    await tx.insert(cashCounts).values({
      ...(await oldSystemAnswer(tx, closing.branchId, oldSystem)),
      closingId: closing.id,
      position: counts.length + 1,
      notes,
      total,
      countedBy: actor.id,
      countedByName: actor.fullName,
    });
    const isWitnessing = actor.id !== closing.cashierId;
    if (isWitnessing || total === expectedOf(closing)) {
      const witness = isWitnessing ? actor : null;
      await endClosing(tx, actor, closing, { counted: total, witness, note: null }, meta);
    }
    return viewClosing(tx, actor, closing.id);
  }
}

/** القفل بترتيب واحد: المندوب، ثم إقفاله */
async function lockClosing(tx: Tx, actor: Actor, id: number): Promise<ClosingRecord> {
  const [known] = await tx
    .select()
    .from(cashClosings)
    .where(and(eq(cashClosings.id, id), inBranches(actor, cashClosings.branchId)));
  if (!known) throw notFound("استلام النقد");
  await lockCourier(tx, known.courierId);
  const open = await openClosing(tx, known.courierId);
  if (open?.id !== id) throw new AppError(409, "already_closed", "استُلم نقد المندوب");
  return open;
}

const toRow = ({
  closing,
  branchName,
}: {
  closing: ClosingRecord;
  branchName: string;
}): ClosingRow => {
  const counted = closing.counted ?? 0;
  return {
    id: closing.id,
    courierName: closing.courierName,
    branchName,
    cashierName: closing.cashierName,
    closedAt: (closing.closedAt ?? closing.startedAt).toISOString(),
    shipments: closing.shipments,
    owed: closing.owed,
    commission: closing.commission,
    counted,
    difference: counted - expectedOf(closing),
  };
};
