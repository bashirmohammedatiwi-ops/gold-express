import {
  ESCALATION_LEVELS,
  STATUS_LABELS,
  TICKET_CHANNELS,
  TICKET_EVENTS,
  TICKET_RATINGS,
  type TicketDetail,
  type TicketEvent,
} from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { Lines, textLink } from "@/components/ui";
import { formatMoment } from "@/lib/format";

type Line = readonly [string, ReactNode];
const line = (label: string, value: ReactNode): Line[] => (value ? [[label, value]] : []);
const link = (href: string, text: ReactNode) => (
  <Link href={href} className={textLink}>
    {text}
  </Link>
);

/** ما يعرفه النظام عنها. الفارغ لا يُعرض */
export function TicketFacts({ ticket }: { ticket: TicketDetail }) {
  const { number, shipment, asker, merchantName, caseId, rating } = ticket;
  return (
    <Lines
      items={[
        ...line("الشحنة", number && link(`/shipments/${number}`, <bdi dir="ltr">{number}</bdi>)),
        ...line(
          "حالها",
          shipment && `${STATUS_LABELS[shipment.status]}، ${shipment.currentBranchName}`,
        ),
        ...line("المندوب", shipment?.courierName),
        ...line("التاجر", asker === "customer" && merchantName),
        ...line("الشكوى على", ticket.about?.name),
        ...line("الفرع", ticket.branchName ?? ESCALATION_LEVELS.at(-1)),
        ...line("القضية", caseId && link(`/cases/${caseId}`, caseId)),
        ...line("وصلت من", `${TICKET_CHANNELS[ticket.channel]}، ${formatMoment(ticket.openedAt)}`),
        ...line("سجلها", ticket.openedByName),
        ...line("تقييمه", rating && TICKET_RATINGS[rating]),
      ]}
    />
  );
}

/** الأحدث أولاً */
export const TicketEvents = ({ events }: { events: TicketEvent[] }) => (
  <ol aria-label="ما قيل" className="divide-y divide-line">
    {events.toReversed().map(({ id, at, kind, actorName, note }) => (
      <li key={id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
        <div className="min-w-0">
          <p className="font-semibold">{TICKET_EVENTS[kind]}</p>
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
