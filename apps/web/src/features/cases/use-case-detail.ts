import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { isOffline, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { caseQuery } from "@/lib/work-queries";
import type { DraftStep } from "./case-actions";

interface CaseDraft {
  id: number;
  scope: string;
  isMine: boolean;
  ownerName: string | null;
  assignmentId: number | null;
  step: Exclude<DraftStep, "assign">;
  reviewed: number | null;
  text: string;
  waitingFor: string;
  outcome: string;
}
export type CaseWritingState = ReturnType<typeof useCaseDetail>["writing"];
/** الملف نفسه يُفتح من القضايا والتعويضات وبالرابط المباشر. */
export function useCaseDetail(id: number) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && can(me, "shipments.read");
  const query = useQuery({ ...caseQuery(id, scope, me.id), enabled });
  const item = enabled && query.isSuccess ? query.data : undefined;
  const [draft, setDraft] = useState<CaseDraft>();
  const transient =
    isOffline(query.error) ||
    (query.error instanceof RequestError &&
      (query.error.status === 408 || query.error.status === 429 || query.error.status >= 500));
  const keep =
    draft &&
    enabled &&
    draft.id === id &&
    draft.scope === scope &&
    can(me, "cases.work") &&
    (item
      ? item.isMine === draft.isMine &&
        item.ownerName === draft.ownerName &&
        (item.events.findLast((event) => event.kind === "assigned")?.id ?? null) ===
          draft.assignmentId &&
        item.steps.includes(draft.step)
      : transient);
  useEffect(() => {
    if (draft && !keep) setDraft(undefined);
  }, [draft, keep]);
  return {
    query,
    item,
    enabled,
    scope,
    writing: { draft: keep && item ? draft : undefined, setDraft },
  };
}
