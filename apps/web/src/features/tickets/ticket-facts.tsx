import {
  can,
  ESCALATION_LEVELS,
  STATUS_LABELS,
  TICKET_CHANNELS,
  TICKET_EVENTS,
  TICKET_RATINGS,
  type TicketDetail,
} from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { EventList } from "@/components/event-list";
import { Lines, textLink } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { SEES_PAYOUTS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";

type Line = readonly [string, ReactNode];
const line = (label: string, value: ReactNode): Line[] => (value ? [[label, value]] : []);
const link = (href: string, text: ReactNode) => (
  <Link href={href} className={textLink}>
    {text}
  </Link>
);

/** ما يعرفه النظام عنها. الفارغ لا يُعرض */
export function TicketFacts({ ticket }: { ticket: TicketDetail }) {
  const me = useMe();
  const shipments = can(me, "shipments.read");
  const payouts =
    SEES_PAYOUTS.some((permission) => can(me, permission)) || can(me, "merchants.write");
  const { number, shipment, asker, merchantName, caseId, payoutId, rating } = ticket;
  return (
    <Lines
      items={[
        ...line(
          "الشحنة",
          number &&
            (shipments ? (
              link(`/shipments/${number}`, <bdi dir="ltr">{number}</bdi>)
            ) : (
              <bdi dir="ltr">{number}</bdi>
            )),
        ),
        ...line(
          "حالها",
          shipment && `${STATUS_LABELS[shipment.status]}، ${shipment.currentBranchName}`,
        ),
        ...line("المندوب", shipment?.courierName),
        ...line("التاجر", asker === "customer" && merchantName),
        ...line("الشكوى على", ticket.about?.name),
        ...line("الفرع", ticket.branchName ?? ESCALATION_LEVELS.at(-1)),
        ...line(
          "الكشف",
          payoutId && (payouts ? link(`/payouts?id=${payoutId}`, payoutId) : payoutId),
        ),
        ...line(
          "القضية",
          caseId &&
            (ticket.opensCase
              ? shipments
                ? link(`/cases/${caseId}`, caseId)
                : caseId
              : `${caseId}، يعمل عليها فرع آخر`),
        ),
        ...line("وصلت من", `${TICKET_CHANNELS[ticket.channel]}، ${formatMoment(ticket.openedAt)}`),
        ...line("سجلها", ticket.openedByName),
        ...line("تقييمه", rating && TICKET_RATINGS[rating]),
      ]}
    />
  );
}

/** أولها طلبه، ونصه أمام الموظف فوقها، فلا يُكتب مرتين */
export const TicketEvents = ({ ticket: { events, text } }: { ticket: TicketDetail }) => (
  <EventList
    label="ما قيل"
    events={events.map((event) => ({
      ...event,
      title: TICKET_EVENTS[event.kind],
      note: event.note === text ? null : event.note,
    }))}
  />
);
