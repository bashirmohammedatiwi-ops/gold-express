/** ما يحق لكل مستخدم في القضية الآن، غير قرار النقد والتعويض */
import { type CaseStep, can, DESKS, isBeingCharged, problemOf, REOPEN_DAYS } from "@dahab/shared";
import { and, eq, or, type SQL, sql } from "drizzle-orm";
import { cases } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { inBranches } from "../../lib/scope.ts";
import type { CaseRow } from "./case-file.ts";

/** الفرعان يريانها، والخاصة للإدارة والمدقق وحدهما، والشكوى لا يراها من هي عليه */
export const casesInScope = (actor: Actor): SQL | undefined =>
  and(
    actor.scope === "company"
      ? undefined
      : and(
          or(inBranches(actor, cases.branchId), inBranches(actor, cases.otherBranchId)),
          eq(cases.isPrivate, false),
        ),
    sql`(${cases.kind} <> 'complaint' or ${cases.heldById} is distinct from ${actor.id})`,
  );

/** ما فيها من تعويض */
export interface Claims {
  /** ينتظر موافقة أو جواب التاجر */
  pending: boolean;
  paid: boolean;
}

/** قد تدفع الشركة بسببها، أو تخص شخصاً: يغلقها من يقرر، وليس من فتحها ولا من تخصه */
const needsDecider = ({ kind, isPrivate }: CaseRow): boolean => {
  const { compensates, about, desk } = problemOf(kind);
  return Boolean(
    isPrivate || compensates || about === "courier" || desk === "manager" || desk === "company",
  );
};

/** تعويض واحد في الوقت نفسه، ولا يقترحه من تخصه القضية */
export const mayPropose = (actor: Actor, row: CaseRow, claims: Claims): boolean =>
  can(actor, "compensations.propose") &&
  problemOf(row.kind).compensates === true &&
  row.closedAt === null &&
  row.shipmentId !== null &&
  row.heldById !== actor.id &&
  !claims.pending;

/** نقص حُسم على الشركة أو الموظف: كم بقي منه لم يصل. null لمن لا يستلمه */
export function lateCashLeft(actor: Actor, row: CaseRow): number | null {
  const wasSettled = row.outcome === "company_bears" || row.outcome === "employee_bears";
  const receives = can(actor, "cash.receive") && row.heldById !== null && actor.id !== row.heldById;
  const left = row.value - row.lateCash;
  return wasSettled && receives && left > 0 ? left : null;
}

/** الخطوات تخص ملفاً مفتوحاً للموظف، بخلاف مجرد إرسال بلاغ. */
export const CASE_ACCESS = ["cases.work", "shipments.read"] as const;
export const canWorkOnCase = (actor: Actor): boolean =>
  CASE_ACCESS.every((permission) => can(actor, permission));

/** التحويل لا يحتاج إلى قراءة تعويضات القضية، بخلاف الإغلاق وإعادة الفتح. */
export const mayAssign = (actor: Actor, row: CaseRow): boolean =>
  canWorkOnCase(actor) &&
  row.closedAt === null &&
  actor.id !== row.heldById &&
  !isBeingCharged(row) &&
  (actor.id === row.ownerId || can(actor, "cases.decide"));

export function stepsFor(actor: Actor, row: CaseRow, claims: Claims | null): CaseStep[] {
  if (!canWorkOnCase(actor)) return [];
  const isSubject = actor.id === row.heldById;
  const decides = can(actor, "cases.decide") && !isSubject;
  const { automatic, desk } = problemOf(row.kind);
  if (row.closedAt) {
    const isRecent = Date.now() - row.closedAt.getTime() < REOPEN_DAYS * 86_400_000;
    return isRecent && !automatic && claims?.paid === false && !isSubject ? ["reopen"] : [];
  }
  if (isSubject || isBeingCharged(row)) return ["note"];
  const isMine = actor.id === row.ownerId;
  const works = isMine || decides;
  const mayClose = needsDecider(row) ? decides && actor.id !== row.openedBy : works;
  // المفقودة وحدها تُغلق بعد رفض تعويضها. بقية الآلية يغلقها ما فتحها
  const isClosable = !automatic || (row.kind === "missing" && row.stage === "decided");
  const steps: [CaseStep, boolean][] = [
    ["note", true],
    ["take", !isMine && (decides || can(actor, DESKS[desk].permission))],
    ["wait", works && row.stage !== "waiting"],
    ["resume", works && row.stage === "waiting"],
    ["ask_decision", isMine && row.stage !== "deciding"],
    ["assign", mayAssign(actor, row)],
    ["close", mayClose && isClosable && claims?.pending === false],
  ];
  return steps.filter(([, allowed]) => allowed).map(([step]) => step);
}
