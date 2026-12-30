"use client";

import {
  type CaseKind,
  type CaseOpening,
  can,
  OPENING_DECISION_LABELS,
  type OpeningDecision,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Lines, WorkPanel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { caseOpeningQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { OpeningDecisionDialog } from "./opening-decision-dialog";

const KINDS: readonly CaseKind[] = ["opening_objection", "moved_delivered", "moved_paid"];
/** قضايا الرصيد القديم لها قراراتها، وليست قرارات النقد المعتادة */
export const isAboutOpening = (kind: CaseKind): boolean => KINDS.includes(kind);

/** ما قاله التاجر عن رصيده القديم، أو سطر القطعة، وقرار الإدارة فيه */
export function CaseOpeningPanel({ caseId }: { caseId: number }) {
  const base = caseOpeningQuery(caseId);
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && can(me, "shipments.read");
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const data = enabled && query.isSuccess ? query.data : undefined;
  const [asked, setAsked] = useState<OpeningDecision>();
  if (!data) return null;
  const { refusal, objections, parcel } = data;
  const decisions = can(me, "cases.decide") ? data.decisions : [];
  // حُسمت، وسبب القرار في بطاقة القضية
  if (!parcel && !refusal && decisions.length + objections.length === 0) return null;
  return (
    <WorkPanel
      actions={
        decisions.length > 0 &&
        decisions.map((decision) => (
          <Button
            key={decision}
            size="main"
            // جوابان متساويان يُختار بينهما بعد السؤال، فلا يدفع الزر إلى أحدهما
            variant={decisions.length === 1 ? "gold" : "secondary"}
            onClick={() => setAsked(decision)}
          >
            {OPENING_DECISION_LABELS[decision]}
          </Button>
        ))
      }
    >
      <h2 className="text-lg">في الرصيد القديم</h2>
      {objections.map((objection) => (
        <Objection key={objection.id} {...objection} />
      ))}
      {parcel && (
        <Lines
          items={[
            ["الرقم القديم", <bdi key="number">{parcel.oldNumber}</bdi>],
            ["مبلغها", formatNumber(parcel.cash)],
            ["أجرتها", formatNumber(parcel.fee)],
          ]}
        />
      )}
      {refusal && <p className="text-muted">{refusal}</p>}
      {asked && decisions.includes(asked) && (
        <OpeningDecisionDialog
          caseId={caseId}
          opening={data}
          decision={asked}
          onClose={() => setAsked(undefined)}
        />
      )}
    </WorkPanel>
  );
}

const Objection = ({ label, written, said, note, accepted }: CaseOpening["objections"][number]) => (
  <div className="grid gap-1 rounded-control border border-line p-4">
    <p className="flex flex-wrap items-center justify-between gap-2">
      <b>{label}</b>
      {accepted !== null && (
        <Badge tone={accepted === 0 ? "neutral" : "good"}>
          {accepted === 0 ? "رُفض" : `قُبل ${formatNumber(Math.abs(accepted))}`}
        </Badge>
      )}
    </p>
    <p className="text-muted">
      {written === null ? "ليس في كشفه" : `في كشفه ${formatNumber(written)}`}، ويقول{" "}
      {formatNumber(said)}
    </p>
    <p className="wrap-anywhere">{note}</p>
  </div>
);
