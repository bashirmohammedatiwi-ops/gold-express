import {
  CASE_EVENTS,
  type CaseDetail,
  type CaseEvent,
  ESCALATION_LEVELS,
  STATUS_LABELS,
} from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { Lines, textLink } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";

type Line = readonly [string, ReactNode];
const line = (label: string, value: ReactNode): Line[] => (value ? [[label, value]] : []);
const link = (href: string, text: ReactNode) => (
  <Link href={href} className={textLink}>
    {text}
  </Link>
);

/** ما يعرفه النظام عنها. الفارغ لا يُعرض */
export function CaseFacts({ item }: { item: CaseDetail }) {
  const { shipment } = item;
  return (
    <Lines
      items={[
        ...(shipment
          ? [
              ...line(
                "الشحنة",
                link(`/shipments/${shipment.number}`, <bdi dir="ltr">{shipment.number}</bdi>),
              ),
              ...line("حالتها", `${STATUS_LABELS[shipment.status]}، ${shipment.currentBranchName}`),
              ...line("الزبون", shipment.recipientName),
              ...line("مبلغها", shipment.codAmount && formatNumber(shipment.codAmount)),
              ...line("أجرتها", shipment.fee && formatNumber(shipment.fee)),
              ...line(
                "قيمتها المعلنة",
                shipment.declaredValue && formatNumber(shipment.declaredValue),
              ),
            ]
          : line("القيمة", item.value !== 0 && amountText(item.value))),
        ...line("التاجر", item.merchantName),
        ...line(shipment ? "كانت بعهدة" : "تخص", item.heldByName),
        ...line("نقل النقد", item.transferId && link(`/remit/${item.transferId}`, item.transferId)),
        ...line("وصلت إلى", item.level > 0 && !item.closedAt && ESCALATION_LEVELS[item.level]),
        ...line("فتحها", `${item.openedByName ?? "النظام"}، ${formatMoment(item.openedAt)}`),
      ]}
    />
  );
}

/** الأحدث أولاً */
export const CaseEvents = ({ events }: { events: CaseEvent[] }) => (
  <ol aria-label="ما حدث" className="divide-y divide-line">
    {events.toReversed().map(({ id, at, kind, actorName, note }) => (
      <li key={id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
        <div className="min-w-0">
          <p className="font-semibold">{CASE_EVENTS[kind]}</p>
          <p className="text-xs text-muted">{actorName ?? "النظام"}</p>
          {note && <p className="mt-1 wrap-anywhere">{note}</p>}
        </div>
        <time dateTime={at} className="text-xs text-muted">
          {formatMoment(at)}
        </time>
      </li>
    ))}
  </ol>
);
