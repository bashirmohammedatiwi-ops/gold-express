import { CHARGE_STAGES, type Charge } from "@dahab/shared";
import type { DotTone } from "@/components/ui";
import { formatDeadline, formatMoment } from "@/lib/format";

export function dotOf({ stage, dueAt }: Charge): DotTone {
  if (stage === "settled") return "good";
  if (stage === "dropped") return "none";
  return dueAt !== null && new Date(dueAt) < new Date() ? "bad" : "warn";
}

/** المرحلة وموعدها. القسط يُقال تاريخه، والمهلة يُقال ما بقي منها */
export function stateOf({ stage, dueAt }: Charge): string {
  if (!dueAt) return CHARGE_STAGES[stage];
  const when =
    stage === "instalments" ? `القسط القادم ${formatMoment(dueAt)}` : formatDeadline(dueAt);
  return `${CHARGE_STAGES[stage]}، ${when}`;
}
