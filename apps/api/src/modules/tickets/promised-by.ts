/** ما نعد به صاحب التذكرة: موعد لم يفت، أو أننا تأخرنا. التاجر والزبون يقرآن الوعد نفسه */
import type { CaseStage } from "@dahab/shared";
import type { TicketRow } from "./ticket-file.ts";

export interface Promised {
  /** null: ليس الدور علينا، أو لا موعد نعرفه، أو فات */
  replyBy: string | null;
  isLate: boolean;
}

export interface CaseTime {
  stage: CaseStage;
  dueAt: Date;
}

/** قضية تنتظر غيرنا أو حُسمت: عدادها واقف، فموعدها القديم ليس وعداً */
const NO_CLOCK: readonly CaseStage[] = ["waiting", "decided", "closed"];

export function promisedBy(
  { status, dueAt }: Pick<TicketRow, "status" | "dueAt">,
  about: CaseTime | null,
  now = new Date(),
): Promised {
  const caseDueAt = about && !NO_CLOCK.includes(about.stage) ? about.dueAt : null;
  const due = status === "open" ? dueAt : status === "in_case" ? caseDueAt : null;
  const isLate = due !== null && due < now;
  return { replyBy: isLate ? null : (due?.toISOString() ?? null), isLate };
}
