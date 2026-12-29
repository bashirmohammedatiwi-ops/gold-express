import { ASSIGN_QUESTIONS, type AssignQuestion, type BulkResult } from "@dahab/shared";

type Item = BulkResult["items"][number];
export interface Reason {
  code: string;
  message: string;
  numbers: string[];
}
export interface Groups {
  changes: string[];
  /** ينتظر موافقة من ينفذ */
  questions: (Reason & { code: AssignQuestion })[];
  /** ينتظر جواب الزبون أو التاجر، ومكانه المتابعة */
  answers: string[];
  refused: Reason[];
  failed: string[];
}

const isQuestion = (code: string | null): code is AssignQuestion =>
  code !== null && code in ASSIGN_QUESTIONS;

/** النتيجة كما تُقرأ: ما يتغير، وما يحتاج قراراً، وما لا يتغير مجموعاً بسببه */
export function groupsOf(items: readonly Item[]): Groups {
  const groups: Groups = { changes: [], questions: [], answers: [], refused: [], failed: [] };
  const add = <R extends Reason>(list: R[], reason: R) => {
    const same = list.find(({ message }) => message === reason.message);
    if (same) same.numbers.push(...reason.numbers);
    else list.push(reason);
  };
  for (const { number, outcome, code, message } of items) {
    const reason = { message: message ?? "", numbers: [number] };
    if (outcome === "changes") groups.changes.push(number);
    else if (outcome === "failed") groups.failed.push(number);
    else if (isQuestion(code)) add(groups.questions, { ...reason, code });
    else if (outcome === "waits") groups.answers.push(number);
    else add(groups.refused, { ...reason, code: code ?? "" });
  }
  return groups;
}
