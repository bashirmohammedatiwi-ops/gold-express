import { CASE_OUTCOMES, type Case, type CaseCounts, WAITING_FOR } from "@dahab/shared";
import type { DotTone } from "@/components/ui";
import { formatDeadline, formatMoment } from "@/lib/format";

/** «دورك» منها لا يزيد عليها، فلا يُجمع معها */
export const openCases = ({ working, waiting, deciding }: CaseCounts["views"]): number =>
  working + waiting + deciding;

/** ما ينتظر غيرنا لا تمشي مهلته */
export const isLate = ({ dueAt, stage }: Case): boolean =>
  dueAt !== null && stage !== "waiting" && new Date(dueAt) < new Date();

export function toneOf(item: Case): DotTone {
  if (item.closedAt) return item.outcome === "lost" ? "bad" : "good";
  return isLate(item) ? "bad" : "warn";
}

/** أين وصلت: موعدها، أو من ننتظره، أو نتيجتها */
export function stateOf({ outcome, closedAt, waitingFor, dueAt }: Case): string {
  if (closedAt) return `${outcome ? CASE_OUTCOMES[outcome] : "أُغلقت"}، ${formatMoment(closedAt)}`;
  if (waitingFor) return `ننتظر ${WAITING_FOR[waitingFor]}`;
  return dueAt ? formatDeadline(dueAt, "تأخرت") : "";
}
