/** نقل النقد كما يراه المستخدم. من سيعدّه لا يرى مبلغاً قبل أن يثبّت عدّه */
import type { CashCount, Permission, Transfer, TransferDetail } from "@dahab/shared";
import { and, asc, desc, eq, inArray, lt, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import {
  cases,
  cashCounts,
  cashTransfers,
  cashTransferWitnesses,
  users,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { worksInBranch } from "../../lib/covers.ts";
import { notFound } from "../../lib/errors.ts";
import { pageOf } from "../../lib/page.ts";
import { holdersOf } from "../../lib/roles.ts";
import { branchNameOf, inBranches, qualified } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { viewCount } from "../cash/counting.ts";
import { isBlind, type Progress, type TransferRow, transferActions } from "./transfer-rules.ts";

const iso = (moment: Date | null) => moment?.toISOString() ?? null;

export const OPEN_TRANSFERS = ["approved", "counted", "sent"] as const;

const RECEIVE_COUNTS = sql<number>`(select count(*)::int from ${cashCounts}
  where ${cashCounts.transferId} = ${qualified(cashTransfers.id)} and ${cashCounts.side} = 'receive')`;

const selectTransfers = (tx: Tx, where: SQL | undefined) =>
  tx
    .select({
      row: cashTransfers,
      branchName: branchNameOf(cashTransfers.branchId),
      receiveCounts: RECEIVE_COUNTS,
    })
    .from(cashTransfers)
    .where(where)
    .orderBy(desc(cashTransfers.id));
type Found = Awaited<ReturnType<typeof selectTransfers>>[number];

function toTransfer(
  actor: Actor,
  { row, branchName, receiveCounts }: Found,
  witnesses: Progress["witnesses"],
  lateHours: number,
): Transfer {
  const isHidden = isBlind(actor, row, receiveCounts);
  const lateFrom = Date.now() - lateHours * 3_600_000;
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    branchId: row.branchId,
    branchName,
    createdAt: row.createdAt.toISOString(),
    approvedByName: row.approvedByName,
    senderName: row.senderName,
    receiverName: row.receiverName,
    carrierName: row.carrierName,
    seal: row.seal,
    sentAt: iso(row.sentAt),
    receivedAt: iso(row.receivedAt),
    required: isHidden ? null : row.required,
    sent: isHidden ? null : row.sent,
    received: row.received,
    isLate: row.status === "sent" && row.sentAt !== null && row.sentAt.getTime() < lateFrom,
    note: row.note,
    actions: transferActions(actor, row, { receiveCounts, witnesses }),
  };
}

export async function listTransfers(
  tx: Tx,
  actor: Actor,
  where: SQL | undefined,
  size: number,
): Promise<{ items: Transfer[]; nextCursor: number | null }> {
  const found = await selectTransfers(
    tx,
    and(where, inBranches(actor, cashTransfers.branchId)),
  ).limit(size + 1);
  const page = pageOf(found, ({ row }) => row.id, size);
  const witnesses = await witnessesOf(
    tx,
    page.items.map(({ row }) => row.id),
  );
  const late = new Map<number, number>();
  for (const branchId of new Set(page.items.map(({ row }) => row.branchId))) {
    late.set(branchId, (await workplaceOf(tx, branchId)).rules.transferHours);
  }
  return {
    ...page,
    items: page.items.map((item) =>
      toTransfer(
        actor,
        item,
        witnesses.filter(({ transferId }) => transferId === item.row.id),
        late.get(item.row.branchId) ?? 0,
      ),
    ),
  };
}
export const beforeCursor = (cursor: number | undefined) =>
  cursor ? lt(cashTransfers.id, cursor) : undefined;

export async function viewTransfer(tx: Tx, actor: Actor, id: number): Promise<TransferDetail> {
  const here = and(eq(cashTransfers.id, id), inBranches(actor, cashTransfers.branchId));
  const [found] = await selectTransfers(tx, here);
  if (!found) throw notFound("نقل النقد");
  const { row } = found;
  const { rules } = await workplaceOf(tx, row.branchId);
  const witnesses = await witnessesOf(tx, [id]);
  const view = toTransfer(actor, found, witnesses, rules.transferHours);
  const isHidden = isBlind(actor, row, found.receiveCounts);
  const opened = await tx.select({ id: cases.id }).from(cases).where(eq(cases.transferId, id));
  return {
    ...view,
    sums: isHidden || row.kind !== "remit" ? null : row.sums,
    sendCounts: isHidden ? [] : await countsOf(tx, id, "send"),
    receiveCounts: await countsOf(tx, id, "receive"),
    witnesses: witnesses.map(({ id: userId, name, confirmedAt }) => ({
      id: userId,
      name,
      confirmedAt,
    })),
    acceptedByName: row.acceptedByName,
    ...(view.actions.includes("pack")
      ? await peopleFor(tx, row)
      : { carriers: [], candidates: [] }),
    caseIds: isHidden ? [] : opened.map((opening) => opening.id),
  };
}

export async function countsOf(
  tx: Tx,
  transferId: number,
  side: "send" | "receive",
): Promise<CashCount[]> {
  const rows = await tx
    .select()
    .from(cashCounts)
    .where(and(eq(cashCounts.transferId, transferId), eq(cashCounts.side, side)))
    .orderBy(asc(cashCounts.position));
  return rows.map(viewCount);
}

export async function witnessesOf(tx: Tx, transferIds: number[]) {
  if (transferIds.length === 0) return [];
  const rows = await tx
    .select()
    .from(cashTransferWitnesses)
    .where(inArray(cashTransferWitnesses.transferId, transferIds))
    .orderBy(asc(cashTransferWitnesses.userName));
  return rows.map(({ transferId, userId, userName, confirmedAt }) => ({
    transferId,
    id: userId,
    name: userName,
    confirmedAt: iso(confirmedAt),
  }));
}

/** من يحمله مندوب في الفرع، ومن يشهد عليه موظف في المكان الذي يخرج منه */
export async function peopleFor(tx: Tx, row: TransferRow) {
  const person = { id: users.id, name: users.fullName };
  const carriers = await tx
    .select(person)
    .from(users)
    .where(and(eq(users.branchId, row.branchId), users.isActive, holdersOf("shipments.carry")))
    .orderBy(asc(users.fullName));
  const stands = (permission: Permission) =>
    row.kind === "fund"
      ? and(eq(users.scope, "company"), holdersOf(permission))
      : worksInBranch(row.branchId, permission);
  const candidates = await tx
    .select(person)
    .from(users)
    .where(
      and(
        users.isActive,
        or(stands("couriers.witness"), stands("cash.approve")),
        row.senderId ? ne(users.id, row.senderId) : undefined,
        notInArray(
          users.id,
          carriers.map(({ id }) => id),
        ),
      ),
    )
    .orderBy(asc(users.fullName));
  return { carriers, candidates };
}
