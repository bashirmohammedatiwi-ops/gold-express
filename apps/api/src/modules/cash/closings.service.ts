/**
 * إقفال نقد المندوب: يعدّ المحاسب ثم يظهر المطلوب.
 * إذا تطابقا أُقفل في اللحظة نفسها. وإذا بقي فرق يجيب المندوب، أو يحضر المشرف، ثم يُقفل وتُفتح قضية بالفرق.
 */
import {
  type CashClosing,
  type ClosingAnswer,
  type ClosingRow,
  closingEntries,
  type closingListQuery,
  commissionNow,
  type NoteCounts,
  totalOf,
} from "@dahab/shared";
import { and, desc, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  cases,
  cashClosings,
  cashCounts,
  courierSetups,
  merchantDues,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { balance, postEntry } from "../../lib/ledger.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { type CourierAtWork, lockCourier } from "../courier-days/held.ts";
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

interface Ending {
  counted: number;
  /** من حضر إذا بقي فرق. null إذا تطابق العدّ أو وافق المندوب */
  witness: Actor | null;
  note: string | null;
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
    notes: NoteCounts,
    meta: RequestMeta,
  ): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.id === courierId) throw forbidden("لا يعدّ المندوب نقد نفسه");
      const courier = await lockCourier(tx, courierId);
      const closing = (await openClosing(tx, courierId)) ?? (await start(tx, actor, courier));
      return this.#addCount(tx, actor, closing, notes, meta);
    });
  }

  /** المشرف يعدّ أمام الاثنين، ويُعتمد عدّه */
  countAsWitness(
    actor: Actor,
    id: number,
    notes: NoteCounts,
    meta: RequestMeta,
  ): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) =>
      this.#addCount(tx, actor, await lockClosing(tx, actor, id), notes, meta),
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
        await this.#end(tx, actor, closing, { counted, witness: null, note: null }, meta);
      }
      return viewClosing(tx, actor, id);
    });
  }

  /** لم يجب المندوب، أو بقي معترضاً بعد إعادة العدّ. يُقفل بحضور المشرف وباسمه */
  witness(actor: Actor, id: number, note: string | null, meta: RequestMeta): Promise<CashClosing> {
    return this.#db.asActor(actor, async (tx) => {
      const closing = await lockClosing(tx, actor, id);
      if (!isWitness(actor, closing)) throw forbidden("يحضر الإقفال مشرف غير المحاسب والمندوب");
      const counts = await countsOf(tx, id);
      const last = lastOf(counts);
      if (closing.answer === "recount" && counts.length === 1) {
        throw new AppError(409, "needs_recount", "طلب المندوب إعادة العدّ. أعيدوه أولاً");
      }
      const { rules } = await workplaceOf(tx, closing.branchId);
      const isEarly =
        closing.answer === null && new Date() < answerUntil(last, rules.cashAnswerMinutes);
      if (isEarly && !note) throw invalidField("note", "اكتب لماذا لم تنتظروا جوابه");
      await this.#end(tx, actor, closing, { counted: last.total, witness: actor, note }, meta);
      return viewClosing(tx, actor, id);
    });
  }

  async #addCount(
    tx: Tx,
    actor: Actor,
    closing: ClosingRecord,
    notes: NoteCounts,
    meta: RequestMeta,
  ): Promise<CashClosing> {
    const counts = await countsOf(tx, closing.id);
    if (!canCount(actor, closing, counts)) {
      throw new AppError(409, "no_more_counts", "أُعيد العدّ مرة. يعدّ المشرف الآن");
    }
    const total = totalOf(notes);
    await tx.insert(cashCounts).values({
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
      await this.#end(tx, actor, closing, { counted: total, witness, note: null }, meta);
    }
    return viewClosing(tx, actor, closing.id);
  }

  /** يكتب القيود، ويجعل حق تجار هذه الشحنات جاهزاً ولو نقص النقد، لأن النقص على موظفنا */
  async #end(
    tx: Tx,
    actor: Actor,
    closing: ClosingRecord,
    { counted, witness, note }: Ending,
    meta: RequestMeta,
  ): Promise<void> {
    const now = new Date();
    const { id, courierId, branchId, owed, commission } = closing;
    const box = { branchId, userId: closing.cashierId };
    const entries = closingEntries({ courierId, branchId, box, owed, commission, counted });
    for (const entry of entries) {
      await postEntry(tx, { ...entry, at: now, branchId, actor, documentId: id });
    }
    const difference = counted - expectedOf(closing);
    await elevated(tx, async () => {
      await tx.update(merchantDues).set({ cashAt: now }).where(eq(merchantDues.closingId, id));
      await tx
        .update(cashClosings)
        .set({
          counted,
          closedAt: now,
          witnessId: witness?.id ?? null,
          witnessName: witness?.fullName ?? null,
          note,
        })
        .where(eq(cashClosings.id, id));
      if (difference === 0) return;
      await tx.insert(cases).values({
        kind: difference < 0 ? "cash_shortage" : "cash_surplus",
        closingId: id,
        branchId,
        heldById: courierId,
        heldByName: closing.courierName,
        value: Math.abs(difference),
        note: note ?? "فرق في إقفال النقد",
        openedBy: actor.id,
        openedByName: actor.fullName,
      });
    });
    await writeAudit(tx, meta, {
      actor,
      action: "cash.courier_closed",
      entity: { id, label: closing.courierName },
      branchId,
      after: { counted, difference, cashier: closing.cashierName, note },
    });
  }
}

const openClosing = async (tx: Tx, courierId: string): Promise<ClosingRecord | undefined> => {
  const [row] = await tx
    .select()
    .from(cashClosings)
    .where(and(eq(cashClosings.courierId, courierId), isNull(cashClosings.closedAt)));
  return row;
};

/** القفل بترتيب واحد: المندوب، ثم إقفاله */
async function lockClosing(tx: Tx, actor: Actor, id: number): Promise<ClosingRecord> {
  const [known] = await tx
    .select()
    .from(cashClosings)
    .where(and(eq(cashClosings.id, id), inBranches(actor, cashClosings.branchId)));
  if (!known) throw notFound("الإقفال");
  await lockCourier(tx, known.courierId);
  const open = await openClosing(tx, known.courierId);
  if (open?.id !== id) throw new AppError(409, "already_closed", "أُقفل نقد المندوب");
  return open;
}

/** يحجز شحنات هذا الإقفال، فما يُسلَّم بعده يدخل في القادم */
async function start(tx: Tx, actor: Actor, courier: CourierAtWork): Promise<ClosingRecord> {
  if (courier.day && !courier.day.closedAt) {
    throw new AppError(409, "day_open", "يؤكد المشرف شحناته أولاً، ثم يُعدّ نقده");
  }
  const { commission, takesAtClosing } = await commissionTerms(tx, courier.id);
  return elevated(tx, async () => {
    const waiting = await tx
      .select({ id: merchantDues.id, cash: merchantDues.cash })
      .from(merchantDues)
      .where(
        and(
          eq(merchantDues.courierId, courier.id),
          isNull(merchantDues.cashAt),
          isNull(merchantDues.voidAt),
        ),
      )
      .for("update");
    if (waiting.length === 0) throw new AppError(409, "no_cash", "لا نقد عليه");
    const owed = waiting.reduce((sum, { cash }) => sum + cash, 0);
    const closing = onlyRow(
      await tx
        .insert(cashClosings)
        .values({
          courierId: courier.id,
          courierName: courier.fullName,
          branchId: courier.branchId,
          cashierId: actor.id,
          cashierName: actor.fullName,
          owed,
          shipments: waiting.length,
          commission: takesAtClosing ? commissionNow(owed, commission) : 0,
        })
        .returning(),
    );
    await tx
      .update(merchantDues)
      .set({ closingId: closing.id })
      .where(
        inArray(
          merchantDues.id,
          waiting.map(({ id }) => id),
        ),
      );
    return closing;
  });
}

async function commissionTerms(tx: Tx, courierId: string) {
  const [setup] = await tx
    .select({ takesAtClosing: courierSetups.takesCommissionAtClosing })
    .from(courierSetups)
    .where(eq(courierSetups.courierId, courierId));
  return {
    takesAtClosing: setup?.takesAtClosing ?? true,
    commission: await balance(tx, "courier_commission", { userId: courierId }),
  };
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
