/** السلفة كما يراها المستخدم، وما يستطيع فعله بها */
import { type Advance, type AdvanceAction, can } from "@dahab/shared";
import { and, asc, eq, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { advanceEvents, advances } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { type AdvanceRow, remainingOf } from "./advance-file.ts";
import { isFull } from "./repay.ts";

const iso = (moment: Date | null) => moment?.toISOString() ?? null;

/** السلفة من مال الشركة كلها، فقرارها للإدارة العامة وحدها */
export const decides = (actor: Actor): boolean =>
  can(actor, "advances.decide") && actor.scope === "company";

export function actionsFor(actor: Actor, row: AdvanceRow): AdvanceAction[] {
  const pays = can(actor, "payouts.prepare") && can(actor, "cash.receive");
  const allowed: Partial<Record<AdvanceRow["status"], [AdvanceAction, boolean][]>> = {
    requested: [
      ["approve", decides(actor) && actor.id !== row.requestedBy],
      ["reject", decides(actor) || actor.id === row.requestedBy],
    ],
    approved: [
      ["pay", pays && actor.id !== row.decidedBy],
      ["reject", decides(actor)],
    ],
    open: [
      ["repay", pays],
      ["repay_ready", can(actor, "payouts.prepare") || decides(actor)],
      // من طلبها أو وافق عليها أو صرفها لا يحمّلها على الشركة
      [
        "write_off",
        decides(actor) && ![row.requestedBy, row.decidedBy, row.paidBy].includes(actor.id),
      ],
    ],
  };
  return (allowed[row.status] ?? []).filter(([, isAllowed]) => isAllowed).map(([action]) => action);
}

export const advancesWhere = (tx: Tx, actor: Actor, where: SQL | undefined) =>
  tx
    .select({ row: advances, branchName: branchNameOf(advances.branchId) })
    .from(advances)
    .where(and(inBranches(actor, advances.branchId), where));

export function toAdvance(
  actor: Actor,
  { row, branchName }: { row: AdvanceRow; branchName: string },
): Advance {
  return {
    id: row.id,
    merchantId: row.merchantId,
    merchantName: row.merchantName,
    branchName,
    status: row.status,
    amount: row.amount,
    repaid: row.repaid,
    writtenOff: row.writtenOff,
    remaining: row.paidAt === null ? 0 : remainingOf(row),
    requestedByName: row.requestedByName,
    requestedAt: row.createdAt.toISOString(),
    requestNote: row.requestNote,
    decidedByName: row.decidedByName,
    decisionNote: row.decisionNote,
    payBy: iso(row.payBy),
    paidAt: iso(row.paidAt),
    paidByName: row.paidByName,
    receiverName: row.receiverName,
    paper: row.paper,
    fullFrom: iso(row.fullFrom),
    fullReason: row.fullReason ?? (isFull(row) ? "late" : null),
    caseId: row.caseId,
    actions: actionsFor(actor, row),
  };
}

export async function eventsOf(tx: Tx, advanceId: number) {
  const events = await tx
    .select()
    .from(advanceEvents)
    .where(eq(advanceEvents.advanceId, advanceId))
    .orderBy(asc(advanceEvents.id));
  return events.map(({ id, at, kind, actorName, amount, note }) => ({
    id,
    at: at.toISOString(),
    kind,
    actorName,
    amount,
    note,
  }));
}
