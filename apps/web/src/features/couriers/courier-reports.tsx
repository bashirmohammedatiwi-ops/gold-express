"use client";

import { COURIER_REPORT_LABELS, type CourierReport, can, WAITING_REPORTS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, ButtonLink, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatMoment, formatMoney } from "@/lib/format";
import { mapOf } from "@/lib/map";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { caseReportsQuery, waitingReportsQuery } from "@/lib/work-queries";

/** مندوب في خطر أو توقف في الطريق: يتصل به الفرع، ثم يكتب له الرد */
export function WaitingReports({ branchId }: { branchId: number }) {
  const { data = [] } = useQuery(waitingReportsQuery(branchId));
  if (data.length === 0) return null;
  return (
    <Panel waiting className="bg-gold-wash!">
      <PanelTitle>ينتظرون ردك الآن</PanelTitle>
      <Reports reports={data} showsCase />
    </Panel>
  );
}

/** ما وصل من هاتفه عن هذه القضية، لمن يرد عليه */
export function CaseReports({ caseId }: { caseId: number }) {
  const me = useMe();
  const answers = can(me, "couriers.supervise") || can(me, "cases.decide");
  const base = caseReportsQuery(caseId);
  const scope = useTicketScope();
  const enabled = !!scope && answers;
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const data = enabled && query.isSuccess ? query.data : [];
  if (data.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>بلاغ المندوب من هاتفه</PanelTitle>
      <Reports reports={data} />
    </Panel>
  );
}

const Reports = ({
  reports,
  showsCase = false,
}: {
  reports: CourierReport[];
  showsCase?: boolean;
}) => (
  <ul className="divide-y divide-line px-5 pb-2">
    {reports.map((report) => (
      <li key={report.id} className="py-4">
        <Report report={report} showsCase={showsCase} />
      </li>
    ))}
  </ul>
);

function Report({ report, showsCase }: { report: CourierReport; showsCase: boolean }) {
  const [answering, setAnswering] = useState(false);
  const { id, kind, courierName, courierPhone, number, amount, place, caseId, answer } = report;
  const mayAnswer = answer === null && (caseId === null || WAITING_REPORTS.includes(kind));
  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="min-w-56 flex-1">
        <p className="text-lg font-bold">
          {courierName}: {COURIER_REPORT_LABELS[kind]}
        </p>
        <p className="text-muted">
          {[formatMoment(report.at), amount && `نحو ${formatMoney(amount)}`, place]
            .filter(Boolean)
            .join("، ")}
        </p>
        <p className="flex flex-wrap gap-x-4">
          {number && (
            <Link href={`/shipments/${number}`} className={textLink}>
              الشحنة <bdi dir="ltr">{number}</bdi>
            </Link>
          )}
          {showsCase && caseId !== null && (
            <Link href={`/cases/${caseId}`} className={textLink}>
              القضية {caseId}
            </Link>
          )}
        </p>
        {caseId === null && answer === null && (
          <p>لم تُفتح لها قضية، لأن الشحنة لم تكن معه عندما وصل البلاغ. اسأله عنها.</p>
        )}
        {answer !== null && (
          <p className="wrap-anywhere">
            <b>رد {report.answeredByName}:</b> {answer}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2.5">
        <Place report={report} />
        <ButtonLink href={`tel:${courierPhone}`} variant="secondary">
          <Phone aria-hidden className="size-4.5" />
          اتصل به
        </ButtonLink>
        {mayAnswer && <Button onClick={() => setAnswering(true)}>اكتب الرد</Button>}
      </div>
      {answering && (
        <NoteDialog
          path={`/courier-reports/${id}/answer`}
          title={`الرد على ${courierName}`}
          description="يقرؤه في هاتفه الآن، ويبقى في سجل القضية."
          label="ماذا يفعل الآن، ومن يأتيه؟"
          field="answer"
          action="أرسل الرد"
          onClose={() => setAnswering(false)}
        />
      )}
    </div>
  );
}

function Place({ report: { lat, lng, kind } }: { report: CourierReport }) {
  if (lat === null || lng === null) {
    return WAITING_REPORTS.includes(kind) ? <p className="text-muted">لم يصل موقعه</p> : null;
  }
  return (
    <ButtonLink href={mapOf({ lat, lng })} target="_blank" rel="noreferrer" variant="secondary">
      <MapPin aria-hidden className="size-4.5" />
      موقعه على الخريطة
    </ButtonLink>
  );
}
