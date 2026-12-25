/** التحميل كما يُعرض: قائمة من يقرر ومن يستلم الأقساط، وملف واحد، وما يخص صاحبه */
import {
  BEFORE_DEBT,
  type Charge,
  type ChargeDetail,
  type ChargeView,
  type chargeListQuery,
  isBeforeDebt,
  remainingOf,
} from "@dahab/shared";
import {
  aliasedTable,
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  ne,
  type SQL,
  sum,
} from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { cases, chargeEvents, charges, merchantDues } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { chargeStepsFor } from "./charge-rules.ts";

type Query = z.output<typeof chargeListQuery>;

const VIEWS: Record<ChargeView, SQL> = {
  deciding: inArray(charges.stage, ["reply", "decision", "objection", "review"]),
  consent: eq(charges.stage, "consent"),
  paying: inArray(charges.stage, ["instalments", "refund"]),
  done: inArray(charges.stage, ["settled", "dropped"]),
};

/** ما على غيره. ما يخصه هو يراه من شاشته وحدها */
export const listCharges = (db: Db, actor: Actor, query: Query, size = PAGE) =>
  db.asActor(actor, async (tx) => {
    const items = await chargesWhere(
      tx,
      actor,
      and(
        VIEWS[query.view],
        inBranches(actor, charges.branchId),
        ne(charges.userId, actor.id),
        query.branchId ? eq(charges.branchId, query.branchId) : undefined,
        query.cursor ? lt(charges.id, query.cursor) : undefined,
      ),
      size + 1,
    );
    return pageOf(items, ({ id }) => id, size);
  });

/** ما ينتظر من صاحبه رداً أو موافقة، وما يسدده */
export const myCharges = (db: Db, actor: Actor): Promise<Charge[]> =>
  db.asActor(actor, (tx) =>
    chargesWhere(
      tx,
      actor,
      and(
        eq(charges.userId, actor.id),
        inArray(charges.stage, [...BEFORE_DEBT, "instalments", "refund"]),
      ),
      PAGE,
    ),
  );

export const readCharge = (db: Db, actor: Actor, id: number): Promise<ChargeDetail> =>
  db.asActor(actor, async (tx) => {
    const [charge] = await chargesWhere(tx, actor, eq(charges.id, id), 1);
    if (!charge) throw notFound("الإجراء");
    const events = await tx
      .select()
      .from(chargeEvents)
      .where(eq(chargeEvents.chargeId, id))
      .orderBy(asc(chargeEvents.id));
    return {
      ...charge,
      events: events.map(({ id, at, kind, actorName, amount, paper, note }) => ({
        id,
        at: at.toISOString(),
        kind,
        actorName,
        amount,
        paper,
        note,
      })),
    };
  });

/** القاعدة تحصرها في صاحبها ومن يحق له */
export async function chargesWhere(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  limit: number,
): Promise<Charge[]> {
  const rows = await tx
    .select({ row: charges, branchName: branchNameOf(charges.branchId) })
    .from(charges)
    .where(where)
    .orderBy(desc(charges.id))
    .limit(limit);
  const uncertain = await depositsBehind(
    tx,
    rows.flatMap(({ row }) => (isBeforeDebt(row.stage) ? [row.caseId] : [])),
  );
  return rows.map(({ row, branchName }) => ({
    id: row.id,
    caseId: row.caseId,
    userId: row.userId,
    userName: row.userName,
    branchName,
    ground: row.ground,
    reason: row.reason,
    stage: row.stage,
    value: row.value,
    amount: row.amount,
    monthlyWage: row.monthlyWage,
    instalment: row.instalment,
    remaining: row.stage === "dropped" ? 0 : remainingOf(row),
    paid: row.paid,
    dueAt: row.dueAt?.toISOString() ?? null,
    openedByName: row.openedByName,
    openedAt: row.openedAt.toISOString(),
    decidedByName: row.decidedByName,
    isForCompensation: row.compensationId !== null,
    deposits: uncertain.get(row.caseId) ?? 0,
    steps: chargeStepsFor(actor, row),
  }));
}

/**
 * أمانات تسليم أُلغي حُسب نقدها في الإقفال نفسه. قد يثبت أن بعضها لم يُقبض فيصغر النقص،
 * فيراها من يقرر قبل أن يثبّت المبلغ.
 */
async function depositsBehind(tx: Tx, caseIds: number[]): Promise<Map<number, number>> {
  if (caseIds.length === 0) return new Map();
  const shortage = aliasedTable(cases, "shortage");
  const rows = await elevated(tx, () =>
    tx
      .select({ caseId: shortage.id, sum: sum(cases.value).mapWith(Number) })
      .from(shortage)
      .innerJoin(
        merchantDues,
        and(eq(merchantDues.closingId, shortage.closingId), eq(merchantDues.kind, "delivery")),
      )
      .innerJoin(
        cases,
        and(
          eq(cases.shipmentId, merchantDues.shipmentId),
          eq(cases.kind, "cash_surplus"),
          isNull(cases.closedAt),
        ),
      )
      .where(inArray(shortage.id, caseIds))
      .groupBy(shortage.id),
  );
  return new Map(rows.map(({ caseId, sum }) => [caseId, sum]));
}
