"use client";

import {
  ADVANCE_EVENTS,
  ADVANCE_FULL_REASONS,
  ADVANCE_STATUSES,
  type Advance,
  type AdvanceDetail,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { EventList } from "@/components/event-list";
import { Lines, Notice, textLink } from "@/components/ui";
import { formatDeadline, formatMoment, formatNumber } from "@/lib/format";
import { advanceQuery } from "@/lib/money-queries";

/** ما يجب أن يُقرأ قبل الأرقام: الخصم كله، وقضية الدين */
export function AdvanceNotices({ item }: { item: Advance }) {
  if (item.status !== "open") return null;
  return (
    <>
      {item.fullReason && (
        <Notice tone="warn">
          يُخصم الآن كل ما يصير جاهزاً له: {ADVANCE_FULL_REASONS[item.fullReason]}
        </Notice>
      )}
      {item.caseId && (
        <Notice tone="bad">
          طال تسديدها، ولها{" "}
          <Link href={`/cases/${item.caseId}`} className={textLink}>
            قضية رقم {item.caseId}
          </Link>
        </Notice>
      )}
    </>
  );
}

export function AdvanceFacts({ item }: { item: Advance }) {
  const isPaid = item.paidAt !== null;
  const about: [string, string | null][] = [
    ["الحالة", ADVANCE_STATUSES[item.status]],
    ["المبلغ", isPaid ? formatNumber(item.amount) : null],
    ["سُدد منها", isPaid ? formatNumber(item.repaid) : null],
    ["شُطب منها", item.writtenOff > 0 ? formatNumber(item.writtenOff) : null],
    ["طلبها", `${item.requestedByName}، ${formatMoment(item.requestedAt)}`],
    ["رأي الفرع", item.requestNote],
    ["قررتها الإدارة", item.decidedByName],
    ["ملاحظة القرار", item.decisionNote],
    ["مهلة الصرف", item.status === "approved" && item.payBy ? formatDeadline(item.payBy) : null],
    ["استلمها", item.paidAt && `${item.receiverName}، ${formatMoment(item.paidAt)}`],
    ["رقم السند", item.paper],
    [
      "بعدها يُخصم كل شيء",
      item.status === "open" && !item.fullReason && item.fullFrom
        ? formatMoment(item.fullFrom)
        : null,
    ],
  ];
  return <Lines items={about.flatMap(([label, value]) => (value ? [[label, value]] : []))} />;
}

export function AdvanceEvents({ id }: { id: number }) {
  const events = useQuery(advanceQuery(id)).data?.events ?? [];
  return (
    <EventList
      label="ما حدث في السلفة"
      events={events.map((event) => ({ ...event, title: titleOf(event) }))}
    />
  );
}

const titleOf = ({ kind, amount }: AdvanceDetail["events"][number]): string =>
  amount === null ? ADVANCE_EVENTS[kind] : `${ADVANCE_EVENTS[kind]}، ${formatNumber(amount)}`;
