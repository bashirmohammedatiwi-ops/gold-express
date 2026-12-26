/** صف التعويض وخطواته، ومن يقرره الآن، وما يحدث لقضيته */
import {
  approvalFor,
  type CompensationBasis,
  type CompensationReason,
  type CompensationStatus,
  type CompensationStep,
  DECISION_ALLOWANCE,
  isFeeReason,
  type Scope,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, compensationSteps, compensations } from "../../db/schema/index.ts";
import type { Signer } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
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
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { barredFrom, type CompensationRow, type File, neededScope } from "./compensation-rules.ts";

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
export async function sendToJudge(tx: Tx, about: CaseRow, row: CompensationRow): Promise<void> {
  const isKnown = row.amount !== null;
  const file = { row, about, history: await historyOf(tx, row.id) };
  const { post, due } = await elevated(tx, async () => ({
    post: await postFor(tx, {
      kind: about.kind,
      branchId: about.branchId,
      level: isKnown ? LEVEL_OF[neededScope(file)] : Math.min(about.level, 1),
      except: isKnown ? barredFrom(file) : [about.heldById],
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

/** من الأقدم */
const historyOf = (tx: Tx, id: number) =>
  elevated(tx, () =>
    tx
      .select()
      .from(compensationSteps)
      .where(eq(compensationSteps.compensationId, id))
      .orderBy(asc(compensationSteps.id)),
  );

export async function readFile(tx: Tx, row: CompensationRow): Promise<File> {
  return elevated(tx, async () => {
    const about = onlyRow(await tx.select().from(cases).where(eq(cases.id, row.caseId)));
    const history = await historyOf(tx, row.id);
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
  actor: (Signer & { scope?: Scope }) | null,
  note: string,
) =>
  elevated(tx, () =>
    tx.insert(compensationSteps).values({
      compensationId: row.id,
      step,
      round: row.round,
      amount: row.amount,
      actorId: actor?.id ?? null,
      memberId: actor?.memberId ?? null,
      actorName: actor?.fullName ?? null,
      actorScope: actor?.scope ?? null,
      note,
    }),
  );

/** ينتظر قراراً أو جواب التاجر */
export const LIVE = ["proposed", "objected", "approved"] as const satisfies CompensationStatus[];

/**
 * في القضية الواحدة قد يُطلب ردّ الأجرة وتعويض البضاعة معاً. تتبع القضية ما ينتظر قراراً منهما،
 * ثم ما ينتظر جواب التاجر. false إذا لم يبق شيء ينتظر.
 */
export async function followClaims(tx: Tx, caseId: number): Promise<boolean> {
  const [next] = await elevated(tx, () =>
    tx
      .select()
      .from(compensations)
      .where(and(eq(compensations.caseId, caseId), inArray(compensations.status, LIVE)))
      .orderBy(sql`${compensations.status} = 'approved'`, asc(compensations.id))
      .limit(1),
  );
  if (!next) return false;
  if (next.status === "approved" && next.payBy) {
    await saveCase(tx, caseId, { stage: "decided", dueAt: next.payBy });
  } else {
    await sendToJudge(tx, await lockCase(tx, caseId), next);
  }
  return true;
}

/** انتهى دوره: تُغلق معه القضية، إلا إذا أُغلقت من قبل أو بقي فيها تعويض آخر */
export async function settleCase(tx: Tx, row: CompensationRow, actor: Who, note: string) {
  const about = await lockCase(tx, row.caseId);
  if (about.closedAt || (await followClaims(tx, about.id))) return;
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
