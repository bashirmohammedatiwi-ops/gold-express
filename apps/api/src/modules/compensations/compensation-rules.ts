/** من يقرر في التعويض ومن ينقل جواب التاجر. لا يوافق أحد على ما فتحه أو اقترحه أو كان طرفاً فيه */
import {
  type CompensationStep,
  can,
  higher,
  OBJECTION_DAYS,
  OBJECTION_ROUNDS,
  reaches,
  type Scope,
} from "@dahab/shared";
import type { compensationSteps, compensations } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { CaseRow } from "../cases/case-file.ts";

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

/** الموافقات على المبلغ الحالي. إعداده من جديد يلغي ما قبله */
export function approvalsOf({ row, history }: Pick<File, "row" | "history">): StepRow[] {
  const current = history.filter(({ round }) => round === row.round);
  const lastRevision = current.findLastIndex(({ step }) => step === "revise");
  return current.slice(lastRevision + 1).filter(({ step }) => step === "approve");
}

const judgedBefore = ({ row, history }: File) =>
  history.filter(
    ({ step, round }) => round < row.round && (step === "approve" || step === "reject"),
  );

/** الاعتراض ينظر فيه من لم يقرر قبله، ودرجته مساوية لمن قرر أو أعلى */
export const neededScope = (file: File): Scope =>
  judgedBefore(file).reduce(
    (needed, { actorScope }) => (actorScope ? higher(needed, actorScope) : needed),
    file.row.neededScope,
  );

function mayJudge(actor: Actor, file: File): boolean {
  const { row, about } = file;
  const judged = [...judgedBefore(file), ...approvalsOf(file)];
  return (
    can(actor, "compensations.approve") &&
    ![row.proposedBy, about.openedBy, about.heldById].includes(actor.id) &&
    !judged.some(({ actorId }) => actorId === actor.id) &&
    reaches(actor.scope, neededScope(file))
  );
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
