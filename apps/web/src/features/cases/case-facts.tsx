import { CASE_EVENTS, type CaseDetail, can, STATUS_LABELS } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { EventList } from "@/components/event-list";
import { Lines, textLink } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { SEES_CASH } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";

type Line = readonly [string, ReactNode];
const line = (label: string, value: ReactNode): Line[] => (value ? [[label, value]] : []);
const link = (href: string, text: ReactNode) => (
  <Link prefetch={false} href={href} className={textLink}>
    {text}
  </Link>
);

/** ما يعرفه النظام عنها. الفارغ لا يُعرض */
export function CaseFacts({ item }: { item: CaseDetail }) {
  const me = useMe();
  const { shipment } = item;
  const number = shipment && <bdi dir="ltr">{shipment.number}</bdi>;
  const seesCash =
    SEES_CASH.some((permission) => can(me, permission)) || can(me, "couriers.witness");
  return (
    <div className="min-w-0 wrap-anywhere">
      <Lines
        items={[
          ...(shipment
            ? [
                ...line(
                  "الشحنة",
                  can(me, "shipments.read")
                    ? link(`/shipments/${shipment.number}`, number)
                    : number,
                ),
                ...line(
                  "حالتها",
                  `${STATUS_LABELS[shipment.status]}، ${shipment.currentBranchName}`,
                ),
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
          ...line(
            "نقل النقد",
            item.transferId &&
              (seesCash ? link(`/remit/${item.transferId}`, item.transferId) : item.transferId),
          ),
          ...line("فتحها", `${item.openedByName ?? "النظام"}، ${formatMoment(item.openedAt)}`),
        ]}
      />
    </div>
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
