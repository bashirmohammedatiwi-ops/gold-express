/** ما يحدث بعد كل قرار في التعويض: يُعدل مبلغه، ويوافق عليه، ويُرفض، ويُعترض عليه، ويُحتفظ به */
import type { compensationStepBody } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { z } from "zod";
import { elevated, type Tx } from "../../db/client.ts";
import { cases } from "../../db/schema/index.ts";
import type { Actor, Signer } from "../../lib/actor.ts";
import { forbidden, invalidField } from "../../lib/errors.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { addEvent, type CaseRow, closeCase, lockCase, saveCase } from "../cases/case-file.ts";
import { keepFound } from "../company-goods/goods-sources.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import {
  addStep,
  assertFirst,
  followClaims,
  isFoundCase,
  neededFor,
  saveCompensation,
  sendToJudge,
  settleCase,
} from "./compensation-file.ts";
import { payOut } from "./compensation-money.ts";
import {
  approvalsOf,
  assertBasis,
  type CompensationRow,
  compensationStepsFor,
  type File,
} from "./compensation-rules.ts";

type StepBody = z.output<typeof compensationStepBody>;

export async function revise(
  tx: Tx,
  actor: Actor,
  file: File,
  shipment: ShipmentRow,
  { amount, basis = file.row.basis, note }: StepBody,
) {
  if (amount === undefined) throw invalidField("amount", "اكتب المبلغ");
  if (amount < file.row.paidAmount) {
    throw invalidField("amount", "دخل مستحق التاجر أكثر من هذا");
  }
  if (amount === file.row.amount && basis === file.row.basis) {
    throw invalidField("amount", "لم يتغير شيء. اكتب مبلغاً آخر");
  }
  assertBasis(shipment, { reason: file.row.reason, basis, amount });
  const needed = await neededFor(tx, { ...file.row, amount });
  const row = await saveCompensation(tx, file.row.id, {
    ...needed,
    amount,
    basis,
    status: file.row.round > 0 ? "objected" : "proposed",
    // من اقترحه أولاً يبقى. وما طلبه النظام باسم أول من كتب مبلغه
    proposedBy: file.row.proposedBy ?? actor.id,
    proposedByName: file.row.proposedByName ?? actor.fullName,
  });
  await addStep(tx, row, "revise", actor, note);
  await addEvent(tx, row.caseId, "compensation", actor, note);
  await sendToJudge(tx, await lockCase(tx, row.caseId), row);
  return row;
}

export async function approve(tx: Tx, actor: Actor, file: File, note: string) {
  // موافقتان على فرع واحد معاً تتجاوزان حده في الشهر
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('compensation_month'), ${file.row.branchId}::int)`,
  );
  const needed = await neededFor(tx, file.row);
  const row = { ...file.row, ...needed };
  if (!compensationStepsFor(actor, { ...file, row }).includes("approve")) {
    throw forbidden("زاد مجموع الفرع هذا الشهر، فيوافق عليه من فوقك");
  }
  await addStep(tx, row, "approve", actor, note);
  await addEvent(tx, row.caseId, "decided", actor, note);
  if (approvalsOf(file).length + 1 < row.neededPeople) {
    const saved = await saveCompensation(tx, row.id, needed);
    await sendToJudge(tx, await lockCase(tx, row.caseId), saved);
    return saved;
  }
  const { rules } = await workplaceOf(tx, row.branchId);
  const now = Date.now();
  const saved = await saveCompensation(tx, row.id, {
    ...needed,
    status: "approved",
    approvedAt: new Date(now),
    payBy: new Date(now + rules.compensationDays * 86_400_000),
    endedAt: null,
  });
  if (saved.amount !== saved.paidAmount) {
    await followClaims(tx, row.caseId);
    return saved;
  }
  // رُد اعتراضه وبقي المبلغ الذي دُفع
  const paid = await payOut(tx, saved, actor);
  await settleCase(tx, paid, actor, note);
  return paid;
}

export async function reject(tx: Tx, actor: Actor, before: CompensationRow, note: string) {
  await addStep(tx, before, "reject", actor, note);
  await addEvent(tx, before.caseId, "decided", actor, note);
  if (before.paidAmount > 0) {
    const row = await saveCompensation(tx, before.id, {
      status: "paid",
      amount: before.paidAmount,
    });
    await settleCase(tx, row, actor, note);
    return row;
  }
  const row = await saveCompensation(tx, before.id, { status: "rejected", endedAt: new Date() });
  if (!(await followClaims(tx, row.caseId))) await saveCase(tx, row.caseId, { stage: "decided" });
  return row;
}

/** ما اتفقنا عليه يُدفع فوراً، والخلاف على الزيادة وحدها. ينظر فيه غير من قرر */
export async function object(tx: Tx, actor: Signer, file: File, note: string) {
  const { row } = file;
  if (row.status === "rejected") {
    await assertFirst(tx, row.shipmentId, row);
  }
  const paid = row.status === "approved" ? await payOut(tx, row, actor) : row;
  const saved = await saveCompensation(tx, row.id, {
    status: "objected",
    round: paid.round + 1,
    endedAt: null,
  });
  await addStep(tx, saved, "object", actor, note);
  await addEvent(tx, row.caseId, "compensation", actor, note);
  const about = await lockCase(tx, row.caseId);
  if (about.closedAt) {
    await saveCase(tx, about.id, {
      stage: "investigating",
      outcome: null,
      closedAt: null,
      closedBy: null,
    });
  }
  await sendToJudge(tx, about, saved);
  return saved;
}

/** احتفظ التاجر بالمبلغ، فالبضاعة لنا */
export async function keep(tx: Tx, actor: Signer | null, { row }: File, note: string) {
  await addStep(tx, row, "keep", actor, note);
  const paid = await payOut(tx, row, actor);
  const found = await closeFound(tx, actor, row, note);
  if (found) await keepFound(tx, paid, found);
  await settleCase(tx, paid, actor, note);
  return paid;
}

/** يعيد القضية التي فُتحت حين وُجدت */
export async function closeFound(
  tx: Tx,
  actor: Signer | null,
  row: CompensationRow,
  note: string,
): Promise<CaseRow | null> {
  const [found] = await elevated(tx, () =>
    tx.select({ id: cases.id }).from(cases).where(isFoundCase(row)),
  );
  if (!found) return null;
  const about = await lockCase(tx, found.id);
  await closeCase(tx, about, { outcome: "solved", actor, note });
  return about;
}
