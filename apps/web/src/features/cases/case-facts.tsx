import { CASE_EVENTS, type CaseDetail, ESCALATION_LEVELS, STATUS_LABELS } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { EventList } from "@/components/event-list";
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

/** أول ما حدث فتحها، وما كُتب عندها هو ما تبدأ به القضية نفسها، فلا يُكتب مرتين */
export const CaseEvents = ({ item: { events, note } }: { item: CaseDetail }) => (
  <EventList
    label="ما حدث"
    events={events.map((event) => ({
      ...event,
      title: CASE_EVENTS[event.kind],
      note: event.note === note ? null : event.note,
    }))}
  />
);
