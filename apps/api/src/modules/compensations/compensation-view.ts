/** التعويضات كما تُعرض: في القضية، وفي قائمة ما ينتظر */
import { type Compensation, can, type compensationListQuery } from "@dahab/shared";
import { and, desc, eq, inArray, isNull, lt, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { cases, compensationSteps, compensations, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { casesInScope } from "../cases/case-rules.ts";
import { approvalsOf, compensationStepsFor } from "./compensation-rules.ts";

type Query = z.output<typeof compensationListQuery>;

/** مبالغها يراها من يعدّها أو يوافق عليها أو يراجع المال */
export const seesCompensations = (actor: Actor): boolean =>
  can(actor, "compensations.propose") ||
  can(actor, "compensations.approve") ||
  can(actor, "money.read");

const VIEWS: Record<Query["view"], SQL> = {
  waiting: inArray(compensations.status, ["proposed", "objected"]),
  answer: eq(compensations.status, "approved"),
  done: inArray(compensations.status, ["paid", "rejected", "taken_back"]),
};

export const listCompensations = (
  db: Db,
  actor: Actor,
  { view, branchId, cursor }: Query,
  size = PAGE,
) =>
  db.asActor(actor, async (tx) => {
    const items = await compensationsWhere(
      tx,
      actor,
      and(
        VIEWS[view],
        branchId ? eq(compensations.branchId, branchId) : undefined,
        cursor ? lt(compensations.id, cursor) : undefined,
      ),
      size + 1,
    );
    return pageOf(items, ({ id }) => id, size);
  });

/** أكثر من هذا لا يجتمع على قضية واحدة */
const MOST_OF_CASE = 20;

export async function compensationsWhere(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  limit = MOST_OF_CASE,
): Promise<Compensation[]> {
  const rows = await tx
    .select({
      row: compensations,
      about: { openedBy: cases.openedBy, heldById: cases.heldById },
      number: shipments.number,
      branchName: branchNameOf(compensations.branchId),
    })
    .from(compensations)
    .innerJoin(cases, eq(cases.id, compensations.caseId))
    .innerJoin(shipments, eq(shipments.id, compensations.shipmentId))
    .where(and(casesInScope(actor), where))
    .orderBy(desc(compensations.id))
    .limit(limit);
  if (rows.length === 0) return [];
  const ids = rows.map(({ row }) => row.id);
  const steps = await tx
    .select()
    .from(compensationSteps)
    .where(inArray(compensationSteps.compensationId, ids))
    .orderBy(compensationSteps.id);
  const found = await foundAgain(
    tx,
    rows.map(({ row }) => row.shipmentId),
  );
  return rows.map(({ row, about, number, branchName }) => {
    const history = steps.filter(({ compensationId }) => compensationId === row.id);
    const isFound = found.has(row.shipmentId);
    return {
      id: row.id,
      caseId: row.caseId,
      number,
      merchantId: row.merchantId,
      merchantName: row.merchantName,
      branchName,
      status: row.status,
      reason: row.reason,
      basis: row.basis,
      amount: row.amount,
      paidAmount: row.paidAmount,
      note: row.note,
      proposedByName: row.proposedByName,
      proposedAt: row.createdAt.toISOString(),
      neededScope: row.neededScope,
      neededPeople: row.neededPeople,
      approvedBy: approvalsOf({ row, history }).map(({ actorName }) => actorName ?? ""),
      approvedAt: row.approvedAt?.toISOString() ?? null,
      payBy: row.payBy?.toISOString() ?? null,
      paidAt: row.paidAt?.toISOString() ?? null,
      round: row.round,
      steps: compensationStepsFor(actor, { row, history, about, isFound }),
    };
  });
}

async function foundAgain(tx: Tx, shipmentIds: number[]): Promise<Set<number | null>> {
  const rows = await tx
    .select({ shipmentId: cases.shipmentId })
    .from(cases)
    .where(
      and(
        inArray(cases.shipmentId, shipmentIds),
        eq(cases.kind, "found_after_payment"),
        isNull(cases.closedAt),
      ),
    );
  return new Set(rows.map(({ shipmentId }) => shipmentId));
}
