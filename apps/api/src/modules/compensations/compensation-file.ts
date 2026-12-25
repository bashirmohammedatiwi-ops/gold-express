/** صف التعويض وخطواته، ودخول مبلغه مستحق التاجر أو خروجه منه */
import {
  approvalFor,
  type CompensationBasis,
  type CompensationReason,
  type CompensationStep,
  compensationLines,
  DECISION_ALLOWANCE,
  isFeeReason,
  reversed,
  type Scope,
} from "@dahab/shared";
import { and, asc, eq, isNull, notInArray, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  cases,
  compensationSteps,
  compensations,
  merchantDues,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { dueAt, workplaceOf } from "../../lib/workplace.ts";
import {
  addEvent,
  type CaseRow,
  closeCase,
  handOver,
  lockCase,
  NOT_WAITING,
  saveCase,
  type Who,
} from "../cases/case-file.ts";
import { postFor } from "../cases/case-owner.ts";
import { relieve } from "../charges/charge-debt.ts";
import { recountOpenPayout } from "../payouts/dues.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import type { CompensationRow, File } from "./compensation-rules.ts";

const LEVEL_OF: Record<Scope, number> = { branch: 1, region: 2, company: 3 };

export interface Proposal {
  reason: CompensationReason;
  basis: CompensationBasis;
  amount: number | null;
  isMass: boolean;
  involvesManager: boolean;
  note: string;
  /** null للنظام عند إعلان الضياع */
  actor: Who;
}

export async function propose(
  tx: Tx,
  about: CaseRow,
  shipment: ShipmentRow,
  { actor, ...proposal }: Proposal,
): Promise<CompensationRow> {
  const branchId = about.branchId ?? shipment.currentBranchId;
  const row = await elevated(tx, async () => {
    const needed = await neededFor(tx, { ...proposal, branchId, id: 0 });
    const row = onlyRow(
      await tx
        .insert(compensations)
        .values({
          ...proposal,
          ...needed,
          caseId: about.id,
          shipmentId: shipment.id,
          merchantId: shipment.merchantId,
          merchantName: shipment.merchantName,
          branchId,
          proposedBy: actor?.id ?? null,
          proposedByName: actor?.fullName ?? null,
        })
        .returning(),
    );
    return row;
  });
  await addEvent(tx, about.id, "compensation", actor, proposal.note);
  await sendToJudge(tx, about, row);
  return row;
}

/** يُحسب عند كل مبلغ وكل موافقة، لأن مجموع الفرع في الشهر يتغير */
export async function neededFor(
  tx: Tx,
  claim: Pick<CompensationRow, "id" | "branchId" | "amount" | "isMass" | "involvesManager">,
) {
  const { rules } = await workplaceOf(tx, claim.branchId);
  const { rows } = await tx.execute<{ total: string }>(
    sql`select compensated_in_month(${claim.branchId}::int, ${claim.id}::int) as total`,
  );
  const { scope, people } = approvalFor(
    { ...claim, amount: claim.amount ?? 0, monthTotal: Number(onlyRow(rows).total) },
    rules,
  );
  return { neededScope: scope, neededPeople: people };
}

/** إلى من يوافق، أو إلى من يكتب مبلغها إذا لم يعرفه النظام */
export async function sendToJudge(
  tx: Tx,
  about: CaseRow,
  row: CompensationRow,
  needed: Scope = row.neededScope,
): Promise<void> {
  const isKnown = row.amount !== null;
  const { post, due } = await elevated(tx, async () => ({
    post: await postFor(tx, {
      kind: about.kind,
      branchId: about.branchId,
      level: isKnown ? LEVEL_OF[needed] : Math.min(about.level, 1),
      except: isKnown ? [row.proposedBy, about.openedBy, about.heldById] : [about.heldById],
      permission: isKnown ? "compensations.approve" : "compensations.propose",
    }),
    due: await dueAt(tx, about.branchId, DECISION_ALLOWANCE),
  }));
  await handOver(tx, about, post, due);
  await saveCase(tx, about.id, {
    ...NOT_WAITING,
    stage: isKnown ? "deciding" : "investigating",
  });
}

export async function readFile(tx: Tx, row: CompensationRow): Promise<File & { about: CaseRow }> {
  return elevated(tx, async () => {
    const about = onlyRow(await tx.select().from(cases).where(eq(cases.id, row.caseId)));
    const history = await tx
      .select()
      .from(compensationSteps)
      .where(eq(compensationSteps.compensationId, row.id))
      .orderBy(asc(compensationSteps.id));
    const [found] = await tx.select({ id: cases.id }).from(cases).where(isFoundCase(row));
    return { row, about, history, isFound: found !== undefined };
  });
}
export const isFoundCase = ({ shipmentId }: Pick<CompensationRow, "shipmentId">) =>
  and(
    eq(cases.shipmentId, shipmentId),
    eq(cases.kind, "found_after_payment"),
    isNull(cases.closedAt),
  );

export const saveCompensation = (
  tx: Tx,
  id: number,
  values: Partial<typeof compensations.$inferInsert>,
): Promise<CompensationRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.update(compensations).set(values).where(eq(compensations.id, id)).returning()),
  );

export const addStep = (
  tx: Tx,
  row: Pick<CompensationRow, "id" | "round" | "amount">,
  step: CompensationStep,
  actor: Pick<Actor, "id" | "fullName" | "scope"> | null,
  note: string,
) =>
  elevated(tx, () =>
    tx.insert(compensationSteps).values({
      compensationId: row.id,
      step,
      round: row.round,
      amount: row.amount,
      actorId: actor?.id ?? null,
      actorName: actor?.fullName ?? null,
      actorScope: actor?.scope ?? null,
      note,
    }),
  );

/**
 * يدخل المبلغ مستحق التاجر جاهزاً لدفعته القادمة (ت1، أو ت5 للأجرة).
 * إذا دُفع بعضه قبل اعتراضه يدخل الفرق وحده. من يناديها أقفل مال التاجر.
 */
export async function payOut(tx: Tx, row: CompensationRow, actor: Who): Promise<CompensationRow> {
  if (row.amount === null) throw new Error(`compensation ${row.id} has no amount to pay`);
  const rest = row.amount - row.paidAmount;
  if (rest > 0) await move(tx, row, rest, actor);
  return saveCompensation(tx, row.id, {
    status: "paid",
    paidAmount: row.amount,
    paidAt: row.paidAt ?? new Date(),
  });
}

/** وُجدت واسترجعها التاجر، فيُخصم ما دُفع له (ت6). وما لم يُدفع بعد يُلغى */
export async function takeBack(tx: Tx, row: CompensationRow, actor: Who): Promise<void> {
  const endedAt = new Date();
  if (row.paidAmount === 0) {
    await saveCompensation(tx, row.id, { status: "rejected", endedAt });
    return;
  }
  await move(tx, row, -row.paidAmount, actor);
  await relieveCharged(tx, row, actor);
  await recountOpenPayout(tx, row.merchantId);
  await saveCompensation(tx, row.id, { status: "taken_back", endedAt });
}

/** عادت البضاعة، فيسقط ما تحمّله موظف عنها. أجرة أُعيدت في القضية نفسها لا تغيّره */
async function relieveCharged(tx: Tx, row: CompensationRow, actor: Who): Promise<void> {
  if (isFeeReason(row.reason)) return;
  await relieve(tx, row.caseId, row.paidAmount, actor, "وُجدت الشحنة وعادت إلى تاجرها");
}

async function move(tx: Tx, row: CompensationRow, amount: number, actor: Who): Promise<void> {
  const at = new Date();
  const forFee = isFeeReason(row.reason);
  const branchId = forFee ? await feeBranchOf(tx, row) : row.branchId;
  const lines = compensationLines(branchId, row.merchantId, Math.abs(amount), forFee);
  const kind = amount < 0 ? "compensation_returned" : forFee ? "fee_refund" : "compensation";
  await postEntry(tx, {
    kind,
    at,
    branchId,
    actor,
    lines: amount < 0 ? reversed(lines) : lines,
    shipmentId: row.shipmentId,
    documentId: row.id,
    note: row.note,
  });
  await elevated(tx, () =>
    tx.insert(merchantDues).values({
      kind,
      at,
      cashAt: at,
      amount,
      merchantId: row.merchantId,
      shipmentId: row.shipmentId,
      branchId,
    }),
  );
}

/** الأجرة إيراد الفرع الذي سلّمها، فيُنقص منه */
const feeBranchOf = async (tx: Tx, { shipmentId }: CompensationRow): Promise<number> =>
  onlyRow(
    await elevated(tx, () =>
      tx
        .select({ branchId: shipments.currentBranchId })
        .from(shipments)
        .where(eq(shipments.id, shipmentId)),
    ),
  ).branchId;

/** انتهى دورها: القضية تُغلق معه، إلا إذا أُغلقت من قبل */
export async function settleCase(tx: Tx, row: CompensationRow, actor: Who, note: string) {
  const about = await lockCase(tx, row.caseId);
  if (about.closedAt) return;
  await closeCase(tx, about, { outcome: "compensated", actor, note });
}

/** لا يُعوّض مرتين عن بضاعة واحدة، ولا تُعاد أجرتها مرتين */
export async function assertFirst(
  tx: Tx,
  shipmentId: number,
  { reason }: Pick<CompensationRow, "reason">,
): Promise<void> {
  const fee = isFeeReason(reason);
  const rows = await elevated(tx, () =>
    tx
      .select({ caseId: compensations.caseId, reason: compensations.reason })
      .from(compensations)
      .where(
        and(
          eq(compensations.shipmentId, shipmentId),
          notInArray(compensations.status, ["rejected", "taken_back"]),
        ),
      ),
  );
  const same = rows.find((row) => isFeeReason(row.reason) === fee);
  if (same) {
    throw new AppError(409, "already_compensated", `لها تعويض في القضية ${same.caseId}`);
  }
}
