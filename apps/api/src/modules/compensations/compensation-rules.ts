/** من يقرر في التعويض ومن ينقل جواب التاجر. لا يوافق أحد على ما فتحه أو اقترحه أو كان طرفاً فيه */
import {
  type CompensationStep,
  can,
  higher,
  isFeeReason,
  OBJECTION_DAYS,
  OBJECTION_ROUNDS,
  reaches,
  type Scope,
} from "@dahab/shared";
import type { compensationSteps, compensations } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import type { CaseRow } from "../cases/case-file.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export type CompensationRow = typeof compensations.$inferSelect;
export type StepRow = typeof compensationSteps.$inferSelect;
export interface File {
  row: CompensationRow;
  /** من الأقدم */
  history: readonly StepRow[];
  about: Pick<CaseRow, "openedBy" | "heldById">;
  /** وُجدت بعد التعويض، وينتظر جواب التاجر */
  isFound: boolean;
}

type Judged = Pick<File, "row" | "history">;

/** الموافقات على المبلغ الحالي. إعداده من جديد يلغي ما قبله */
export function approvalsOf({ row, history }: Judged): StepRow[] {
  const current = history.filter(({ round }) => round === row.round);
  const lastRevision = current.findLastIndex(({ step }) => step === "revise");
  return current.slice(lastRevision + 1).filter(({ step }) => step === "approve");
}

const judgedBefore = ({ row, history }: Judged) =>
  history.filter(
    ({ step, round }) => round < row.round && (step === "approve" || step === "reject"),
  );

/** الاعتراض ينظر فيه من لم يقرر قبله، ودرجته مساوية لمن قرر أو أعلى */
export const neededScope = (file: Judged): Scope =>
  judgedBefore(file).reduce(
    (needed, { actorScope }) => (actorScope ? higher(needed, actorScope) : needed),
    file.row.neededScope,
  );

/** من فتح القضية أو كان طرفاً فيها، وكل من كتب مبلغاً أو قرر من قبل */
export function barredFrom(file: Omit<File, "isFound">): (string | null)[] {
  const { row, about, history } = file;
  const wrote = history.filter(({ step }) => step === "revise");
  const acted = [...wrote, ...judgedBefore(file), ...approvalsOf(file)];
  return [about.openedBy, about.heldById, row.proposedBy, ...acted.map(({ actorId }) => actorId)];
}

const mayJudge = (actor: Actor, file: File): boolean =>
  can(actor, "compensations.approve") &&
  !barredFrom(file).includes(actor.id) &&
  reaches(actor.scope, neededScope(file));

/** المبلغ من أساسه. ما زاد عليه يحتاج فاتورة أو سعر سوق أو اتفاقاً */
export function assertBasis(
  { codAmount, fee, declaredValue }: ShipmentRow,
  { reason, basis, amount }: Pick<CompensationRow, "reason" | "basis"> & { amount: number },
): void {
  if (isFeeReason(reason) !== (basis === "fee")) {
    throw invalidField("basis", "الأجرة وحدها تُعاد عند التأخير أو الخطأ فيها");
  }
  const most = { collected: codAmount - (fee ?? 0), declared: declaredValue ?? 0, fee: fee ?? 0 };
  if (basis in most && amount > most[basis as keyof typeof most]) {
    throw invalidField("amount", "أكبر من أساسه. اختر الفاتورة أو سعر السوق إذا كان له دليل");
  }
}

/** جواب التاجر بعد أن وُجدت شحنته */
const answersTo = (actor: Actor): [CompensationStep, boolean][] => {
  const allowed = can(actor, "compensations.approve");
  return [
    ["take_back", allowed],
    ["keep", allowed],
  ];
};

export function compensationStepsFor(actor: Actor, file: File): CompensationStep[] {
  const { row, about, isFound } = file;
  if (actor.id === about.heldById) return [];
  const proposes = can(actor, "compensations.propose");
  const judges = mayJudge(actor, file);
  const decidedAt = row.approvedAt ?? row.endedAt;
  const mayObject =
    proposes &&
    row.round < OBJECTION_ROUNDS &&
    decidedAt !== null &&
    Date.now() - decidedAt.getTime() < OBJECTION_DAYS * 86_400_000;
  const steps: [CompensationStep, boolean][] = [];
  switch (row.status) {
    case "proposed":
    case "objected":
      steps.push(
        ["approve", judges && row.amount !== null],
        ["reject", judges],
        ["revise", proposes],
      );
      break;
    case "approved":
      if (isFound) steps.push(...answersTo(actor));
      else steps.push(["accept", proposes], ["object", mayObject]);
      break;
    case "rejected":
      steps.push(["object", mayObject]);
      break;
    case "paid":
      if (isFound) steps.push(...answersTo(actor));
      else steps.push(["object", mayObject]);
      break;
    case "taken_back":
      break;
  }
  return steps.filter(([, allowed]) => allowed).map(([step]) => step);
}
