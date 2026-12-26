/** الدفعة وأسطرها كما يراها المستخدم */
import {
  type Due,
  type DuePlace,
  PAYOUT_LINES_SHOWN,
  type Payout,
  type PayoutDetail,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNull, lt, not, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { earlyDues, merchantDues, merchants, payouts, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { IS_EARLY, WITH_EARLY } from "./dues.ts";
import { destinationOf } from "./payout-destination.ts";
import { actionsFor, isAboveLimit, type PayoutRow } from "./payout-rules.ts";

const iso = (moment: Date | null) => moment?.toISOString() ?? null;

/** حد الموافقة الواحدة لكل فرع في الصفحة */
export async function limitsOf(tx: Tx, branchIds: number[]): Promise<Map<number, number>> {
  const limits = new Map<number, number>();
  for (const id of new Set(branchIds)) {
    limits.set(id, (await workplaceOf(tx, id)).rules.payoutLimit);
  }
  return limits;
}

export const toPayout = (
  actor: Actor,
  { row, branchName }: { row: PayoutRow; branchName: string },
  limit: number,
): Payout => ({
  id: row.id,
  merchantId: row.merchantId,
  merchantName: row.merchantName,
  branchId: row.branchId,
  branchName,
  status: row.status,
  method: row.method,
  amount: row.amount,
  lineCount: row.lineCount,
  dueAt: row.dueAt.toISOString(),
  createdAt: row.createdAt.toISOString(),
  preparedByName: row.preparedByName,
  reviewedByName: row.reviewedByName,
  firstApprovedByName: row.firstApprovedByName,
  approvedByName: row.approvedByName,
  paidByName: row.paidByName,
  carrierName: row.carrierName,
  receiverName: row.receiverName,
  outAt: iso(row.outAt),
  paidAt: iso(row.paidAt),
  refusal: row.refusal,
  replacesId: row.replacesId,
  note: row.note,
  needsSecond: isAboveLimit(row, limit),
  isFromApp: row.askedByMember !== null,
  ownerBy: iso(row.ownerBy),
  actions: actionsFor(actor, row, limit),
});

export async function viewPayout(
  tx: Tx,
  actor: Actor,
  id: number,
  lines = PAYOUT_LINES_SHOWN,
): Promise<PayoutDetail> {
  const [found] = await tx
    .select({ row: payouts, branchName: branchNameOf(payouts.branchId) })
    .from(payouts)
    .where(and(eq(payouts.id, id), inBranches(actor, payouts.branchId)));
  if (!found) throw notFound("الدفعة");
  const { rules } = await workplaceOf(tx, found.row.branchId);
  // ما خرج يُؤكَّد لمن كان مسجلاً عند خروجه، ولو تغيّرت الجهة بعده
  const { receivers, heldUntil } = found.row.receivers
    ? { receivers: found.row.receivers, heldUntil: null }
    : await destinationOf(tx, found.row.merchantId);
  const isHere = eq(merchantDues.payoutId, id);
  const hidden = countsCash(actor);
  return {
    ...toPayout(actor, found, rules.payoutLimit),
    ...(await countLines(tx, hidden, isHere)),
    receivers,
    heldUntil,
    lines: await duesWhere(tx, hidden, isHere, { oldestFirst: true, limit: lines }),
  };
}

async function countLines(tx: Tx, hidesUncounted: boolean, where: SQL) {
  const isEarly = isNull(merchantDues.cashAt);
  const isTaken = and(lt(merchantDues.amount, 0), hidesUncounted ? not(isEarly) : undefined);
  const [counts] = await tx
    .select({
      earlyCount: sql<number>`count(*) filter (where ${isEarly})::int`,
      takenCount: sql<number>`count(*) filter (where ${isTaken})::int`,
    })
    .from(merchantDues)
    .where(where);
  return counts ?? { earlyCount: 0, takenCount: 0 };
}

/** hidesUncounted: لمن يعدّ نقد المندوب، فلا يعرف المبلغ قبل عدّه */
export async function duesWhere(
  tx: Tx,
  hidesUncounted: boolean,
  where: SQL | undefined,
  {
    oldestFirst = false,
    limit,
    before,
  }: { oldestFirst?: boolean; limit: number; before?: number | undefined },
): Promise<Due[]> {
  const rows = await tx
    .select({
      due: merchantDues,
      canPayEarly: IS_EARLY.mapWith(Boolean),
      // الشحنة قد تكون من متجر في فرع آخر، فلا يُعرف زبونها هنا
      recipientName: sql<string | null>`(select recipient_name from ${shipments}
        where id = ${merchantDues.shipmentId})`,
    })
    .from(merchantDues)
    .leftJoin(earlyDues, WITH_EARLY)
    .where(and(where, before ? lt(merchantDues.id, before) : undefined))
    .orderBy(oldestFirst ? asc(merchantDues.id) : desc(merchantDues.id))
    .limit(limit);
  const numbers = await numbersOf(
    tx,
    rows.flatMap(({ due }) => due.shipmentId ?? []),
  );
  const names = await namesOf(
    tx,
    rows.flatMap(({ due }) => (due.payeeId === null ? [] : [due.merchantId])),
  );
  return rows.map(({ due, canPayEarly, recipientName }) => {
    const hidden = due.cashAt === null && hidesUncounted;
    return {
      id: due.id,
      at: due.at.toISOString(),
      kind: due.kind,
      number: numbers.get(due.shipmentId ?? 0) ?? due.oldNumber ?? "",
      note: due.reason,
      merchantId: due.merchantId,
      merchantName: names.get(due.merchantId) ?? null,
      recipientName,
      cash: hidden ? null : due.cash,
      fee: due.fee,
      amount: hidden ? null : due.amount,
      place: placeOf(due, canPayEarly),
      isEarly: due.cashAt === null && (canPayEarly || due.payoutId !== null),
      payoutId: due.payoutId,
    };
  });
}

/** رقم الشحنة في كشف التاجر دائماً، ولو كانت من متجره في فرع لا يراه هذا المستخدم */
async function numbersOf(tx: Tx, ids: number[]): Promise<Map<number, string>> {
  const rows = await elevated(tx, () =>
    tx
      .select({ id: shipments.id, number: shipments.number })
      .from(shipments)
      .where(inArray(shipments.id, ids)),
  );
  return new Map(rows.map(({ id, number }) => [id, number]));
}

/** من يستلم عنهم شريكهم */
async function namesOf(tx: Tx, ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select({ id: merchants.id, name: merchants.name })
      .from(merchants)
      .where(inArray(merchants.id, [...new Set(ids)])),
  );
  return new Map(rows.map(({ id, name }) => [id, name]));
}

function placeOf(due: typeof merchantDues.$inferSelect, canPayEarly: boolean): DuePlace {
  if (due.paidAt) return "paid";
  if (due.heldByCaseId || due.waitsFor) return "held";
  if (due.payoutId) return "reserved";
  return due.cashAt || canPayEarly ? "available" : "waiting";
}
