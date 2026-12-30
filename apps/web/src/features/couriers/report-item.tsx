"use client";

import {
  COURIER_REPORT_LABELS,
  type CourierReport,
  can,
  onlyReads,
  WAITING_REPORTS,
} from "@dahab/shared";
import { MapPin, Phone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, ButtonLink, textLink } from "@/components/ui";
import { formatMoment, formatMoney, formatSpan } from "@/lib/format";
import { mapOf } from "@/lib/map";
import { useMe } from "@/lib/queries";
import { ReportAnswer } from "./report-answer";

/** ما أرسله المندوب، وما يحتاجه المشرف للاتصال قبل الرد. */
export function Report({
  report,
  showsCase,
  closed,
  asOf,
  interrupted,
}: {
  report: CourierReport;
  showsCase: boolean;
  closed: boolean;
  asOf: number;
  interrupted: boolean;
}) {
  const me = useMe();
  const [answering, setAnswering] = useState(false);
  const [draft, setDraft] = useState("");
  if (interrupted) return null;
  if (!can(me, "couriers.supervise") && !can(me, "cases.decide")) return null;
  const {
    kind,
    courierName,
    courierPhone,
    number,
    amount,
    place,
    caseId,
    answer,
    at,
    branchName,
    answeredAt,
    answeredByName,
  } = report;
  const reads = can(me, "shipments.read");
  const waiting =
    !closed &&
    answeredAt === null &&
    answer === null &&
    (caseId === null || WAITING_REPORTS.includes(kind));
  const mayAnswer = waiting && report.courierId !== me.id && !onlyReads(me);
  const elapsed = Math.max(0, Math.floor((asOf - Date.parse(at)) / 60_000));
  const shipment = number && (
    <>
      الشحنة <bdi dir="ltr">{number}</bdi>
    </>
  );
  return (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
      <div className="grid min-w-0 flex-1 basis-80 gap-1.5 wrap-anywhere">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-lg font-bold">
            {courierName}: {COURIER_REPORT_LABELS[kind]}
          </p>
          {answer !== null ? (
            <Badge tone="good">تم الرد</Badge>
          ) : (
            waiting && (
              <Badge tone={kind === "danger" ? "bad" : "warn"}>
                {kind === "danger" ? "خطر · اتصل فوراً" : "ينتظر الرد"}
              </Badge>
            )
          )}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted">
          <span>{branchName}</span>
          <time dateTime={at}>{formatMoment(at)}</time>
          {waiting && (
            <b className={kind === "danger" ? "text-bad" : "text-ink"}>منذ {formatSpan(elapsed)}</b>
          )}
          {amount !== null && <b className="text-ink">نحو {formatMoney(amount)}</b>}
        </div>
        {place && (
          <p className="flex items-start gap-1.5">
            <MapPin aria-hidden className="mt-1 size-4 shrink-0" />
            {place}
          </p>
        )}
        {(number || (showsCase && caseId !== null)) && (
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {number &&
              (reads && /^\d+(?:-R\d+)?$/.test(number) ? (
                <Link prefetch={false} href={`/shipments/${number}`} className={textLink}>
                  {shipment}
                </Link>
              ) : (
                shipment
              ))}
            {showsCase &&
              caseId !== null &&
              (reads ? (
                <Link prefetch={false} href={`/cases/${caseId}`} className={textLink}>
                  القضية {caseId}
                </Link>
              ) : (
                <span>القضية {caseId}</span>
              ))}
          </p>
        )}
        {caseId === null && waiting && (
          <p>لم تُفتح لها قضية، لأن الشحنة لم تكن معه عندما وصل البلاغ. اسأله عنها.</p>
        )}
        {answer !== null && (
          <div className="mt-1 grid gap-1 rounded-control bg-sand px-3 py-2">
            <p className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
              <b>{answeredByName ? `رد ${answeredByName}` : "الرد"}</b>
              {answeredAt && (
                <time className="text-muted" dateTime={answeredAt}>
                  {formatMoment(answeredAt)}
                </time>
              )}
            </p>
            <p className="whitespace-pre-line">{answer}</p>
          </div>
        )}
      </div>
      <div className="flex max-w-full flex-wrap items-center gap-2 max-sm:w-full max-sm:*:grow">
        <Place report={report} />
        <ButtonLink href={`tel:${courierPhone}`} variant="secondary">
          <Phone aria-hidden className="size-4.5" />
          اتصل به
        </ButtonLink>
        {mayAnswer && <Button onClick={() => setAnswering(true)}>اكتب الرد</Button>}
      </div>
      {answering && mayAnswer && (
        <ReportAnswer
          draft={draft}
          onDraft={setDraft}
          report={report}
          onClose={() => {
            setDraft("");
            setAnswering(false);
          }}
        />
      )}
    </div>
  );
}

function Place({ report: { lat, lng, kind } }: { report: CourierReport }) {
  if (lat === null || lng === null)
    return WAITING_REPORTS.includes(kind) ? (
      <p className="text-sm text-muted">لم يصل موقعه</p>
    ) : null;
  return (
    <ButtonLink href={mapOf({ lat, lng })} target="_blank" rel="noreferrer" variant="secondary">
      <MapPin aria-hidden className="size-4.5" />
      موقعه على الخريطة
    </ButtonLink>
  );
}
