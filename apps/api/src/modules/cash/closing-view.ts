/** إقفال نقد المندوب كما يراه المستخدم، وما يستطيع فعله فيه */
import { type CashClosing, can } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases, cashClosings, cashCounts, courierSetups } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { viewCount } from "./counting.ts";

export type ClosingRecord = typeof cashClosings.$inferSelect;
export type CountRecord = typeof cashCounts.$inferSelect;

/** عدّ واحد، ثم إعادة واحدة. بعدها يعدّ المشرف */
const CASHIER_COUNTS = 2;

export const expectedOf = ({ owed, commission }: ClosingRecord): number => owed - commission;

export const countsOf = (tx: Tx, closingId: number): Promise<CountRecord[]> =>
  tx
    .select()
    .from(cashCounts)
    .where(eq(cashCounts.closingId, closingId))
    .orderBy(asc(cashCounts.position));

export const lastOf = (counts: readonly CountRecord[]): CountRecord => {
  const last = counts.at(-1);
  if (!last) throw new Error("a closing starts with a count");
  return last;
};

/** المحاسب يعيد العدّ مرة، والمشرف يعدّ مكانه بعد أول عدّ */
export const canCount = (
  actor: Actor,
  closing: ClosingRecord,
  counts: readonly CountRecord[],
): boolean =>
  closing.closedAt === null &&
  (actor.id === closing.cashierId
    ? counts.length < CASHIER_COUNTS
    : isWitness(actor, closing) && counts.length > 0);

export const isWitness = (actor: Actor, closing: ClosingRecord): boolean =>
  can(actor, "couriers.supervise") &&
  actor.id !== closing.cashierId &&
  actor.id !== closing.courierId;

export async function viewClosing(tx: Tx, actor: Actor, id: number): Promise<CashClosing> {
  const [found] = await tx
    .select({ closing: cashClosings, branchName: branchNameOf(cashClosings.branchId) })
    .from(cashClosings)
    .where(
      and(
        eq(cashClosings.id, id),
        inBranches(actor, cashClosings.branchId),
        // رؤية دليل الفروع وحدها لا تسمح للمندوب بفتح محضر غيره.
        can(actor, "money.read") || can(actor, "couriers.supervise") || can(actor, "cash.receive")
          ? undefined
          : eq(cashClosings.courierId, actor.id),
      ),
    );
  if (!found) throw notFound("استلام النقد");
  const { closing, branchName } = found;
  const counts = await countsOf(tx, id);
  const [opened] = await tx.select({ id: cases.id }).from(cases).where(eq(cases.closingId, id));
  const { rules } = await workplaceOf(tx, closing.branchId);
  // هل له راتب، لا كم هو
  const [setup] = await elevated(tx, () =>
    tx
      .select({ salary: courierSetups.salary })
      .from(courierSetups)
      .where(eq(courierSetups.courierId, closing.courierId)),
  );
  const counted = closing.counted ?? lastOf(counts).total;
  const expected = expectedOf(closing);
  const isOpen = closing.closedAt === null;
  return {
    id,
    courierId: closing.courierId,
    courierName: closing.courierName,
    branchName,
    cashierName: closing.cashierName,
    startedAt: closing.startedAt.toISOString(),
    counts: counts.map(viewCount),
    shipments: closing.shipments,
    owed: closing.owed,
    commission: closing.commission,
    hasSalary: (setup?.salary ?? null) !== null,
    expected,
    counted,
    difference: counted - expected,
    answer: closing.answer,
    closedAt: closing.closedAt?.toISOString() ?? null,
    witnessName: closing.witnessName,
    note: closing.note,
    answerUntil:
      isOpen && closing.answer === null
        ? answerUntil(lastOf(counts), rules.cashAnswerMinutes).toISOString()
        : null,
    canRecount: canCount(actor, closing, counts),
    canAnswer: isOpen && closing.answer === null && actor.id === closing.courierId,
    canWitness: isOpen && isWitness(actor, closing),
    caseId: opened?.id ?? null,
  };
}

export const answerUntil = ({ at }: CountRecord, minutes: number): Date =>
  new Date(at.getTime() + minutes * 60_000);
