/** كشف الرصيد القديم: متى يتوقف ومتى يُدفع، وكيف يُصحح بعد أن دخل */
import { correctedDue, type OpeningMoveKind, openingWait } from "@dahab/shared";
import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantDues, openingMoves, openingStatements, openings } from "../../db/schema/index.ts";
import type { Actor, Signer } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { lockMerchantMoney, payeeOf, recountOpenPayout, UNPAID } from "../payouts/dues.ts";

export type Statement = typeof openingStatements.$inferSelect;
export type MoveRow = typeof openingMoves.$inferSelect;
export interface Opened {
  statement: Statement;
  opening: typeof openings.$inferSelect & { approvedAt: Date };
}

/** كشفه من آخر نقل لم يُلغَ. من ينادي بصلاحية النظام يفحص أنه كشفه */
export async function statementOf(tx: Tx, merchantId: number): Promise<Opened | undefined> {
  const [row] = await tx
    .select({ statement: openingStatements, opening: openings })
    .from(openingStatements)
    .innerJoin(openings, eq(openings.id, openingStatements.openingId))
    .where(and(eq(openingStatements.merchantId, merchantId), eq(openings.status, "approved")))
    .orderBy(desc(openings.id))
    .limit(1);
  const approvedAt = row?.opening.approvedAt;
  return row && approvedAt ? { ...row, opening: { ...row.opening, approvedAt } } : undefined;
}

/** قفل مال التاجر أولاً ثم كشفه، كما في كل مكان */
export async function lockStatement(tx: Tx, merchantId: number): Promise<Opened> {
  await lockMerchantMoney(tx, merchantId);
  const found = await statementOf(tx, merchantId);
  if (!found) throw notFound("كشف الرصيد القديم");
  return found;
}

export const saveStatement = (
  tx: Tx,
  { openingId, merchantId }: Statement,
  values: Partial<typeof openingStatements.$inferInsert>,
) =>
  tx
    .update(openingStatements)
    .set(values)
    .where(
      and(eq(openingStatements.openingId, openingId), eq(openingStatements.merchantId, merchantId)),
    );

/** ما بقي من القديم ولا ينتظر شحنته: إما ينتظر كله، أو يُدفع كله. يُعاد بعد كل جواب وتصحيح */
export async function refreshWaits(tx: Tx, merchantId: number): Promise<void> {
  const found = await statementOf(tx, merchantId);
  if (!found) return;
  const { confirmedAt, answer } = found.statement;
  const isMine = and(
    eq(merchantDues.merchantId, merchantId),
    eq(merchantDues.kind, "opening"),
    UNPAID,
    isNull(merchantDues.payoutId),
    or(isNull(merchantDues.waitsFor), ne(merchantDues.waitsFor, "shipment")),
  );
  const [left] = await tx
    .select({ sum: sql<number>`coalesce(sum(${merchantDues.amount}), 0)`.mapWith(Number) })
    .from(merchantDues)
    .where(isMine);
  const waitsFor = openingWait(left?.sum ?? 0, {
    isConfirmed: confirmedAt !== null,
    hasAnswered: answer !== null,
  });
  await tx.update(merchantDues).set({ waitsFor }).where(isMine);
  // خصم صار جاهزاً يدخل دفعة مفتوحة قبل أن يخرج نقدها
  await recountOpenPayout(tx, merchantId);
}

export type NewMove = Omit<typeof openingMoves.$inferInsert, "status" | "doneAt" | "change">;
/** يكتبه منفَّذاً: قرار في قضية، لا ينتظر موافقة ثانية */
export async function recordMove(tx: Tx, move: NewMove, change: number): Promise<void> {
  await tx.insert(openingMoves).values({ ...move, change, status: "done", doneAt: new Date() });
}

export const decidedBy = (kind: Extract<OpeningMoveKind, "objection" | "case">, actor: Actor) => ({
  kind,
  ...{ preparedBy: actor.id, preparedByName: actor.fullName },
  ...{ officeBy: actor.id, officeByName: actor.fullName },
});

interface Correction {
  branchId: number;
  merchantId: number;
  /** لصالحه، أو سالب لما ينقص حقه */
  amount: number;
  /** سبب السطر كما يظهر في كشفه، أو رقم الشحنة القديم ليتبعها إذا أُلغي تسليمها */
  about: { reason: string } | { oldNumber: string };
  waitsFor?: "shipment";
  actor: Signer | null;
  documentId: number;
}
/**
 * سطر جديد وقيده، بتاريخ اليوم. السطر الأول لا يُمس، فيصح ولو كان قد دُفع.
 * يرجع ما كُتب في «أرصدة افتتاحية».
 */
export async function correctDue(tx: Tx, correction: Correction): Promise<number> {
  const { branchId, merchantId, amount, about, waitsFor = null, actor, documentId } = correction;
  const at = new Date();
  await tx.insert(merchantDues).values({
    ...{ kind: "opening", merchantId, branchId, amount, at, cashAt: at, waitsFor },
    ...about,
    payeeId: payeeOf(merchantId),
  });
  const { kind, lines } = correctedDue(branchId, merchantId, amount);
  await postEntry(tx, { kind, lines, at, branchId, documentId, actor });
  await refreshWaits(tx, merchantId);
  return -amount;
}
