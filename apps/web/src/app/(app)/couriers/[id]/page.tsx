"use client";

import { DAY_STATE_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { Headline, ListState, Panel } from "@/components/ui";
import { CourierDayWork } from "@/features/couriers/courier-day-work";
import { HeldPanel } from "@/features/couriers/held-panel";
import { NewPhones } from "@/features/couriers/new-phones";
import { UnplacedResults } from "@/features/couriers/unplaced-results";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { courierDayQuery } from "@/lib/work-queries";

/** يوم مندوب واحد: ما معه، وما ينقص إقفاله، ثم تأكيد الشاهد */
export default function CourierDayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe();
  const query = useQuery(courierDayQuery(id));
  const { data: day } = query;
  const back =
    day && !worksAt(me, day.branchId, "couriers.witness")
      ? { href: `/couriers?branchId=${day.branchId}`, label: "رجوع إلى المندوبين" }
      : { href: "/closing", label: "رجوع إلى تأكيد الإقفال" };
  if (!day) {
    return (
      <Page narrow title="يوم المندوب" back={back}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const amount = day.held.reduce((sum, { codAmount }) => sum + codAmount, 0);
  return (
    <Page
      narrow
      title={day.courierName}
      back={back}
      description={`${day.branchName}، ${formatDate(day.day)}، ${DAY_STATE_LABELS[day.state]}`}
      download={{ name: "courier-day", filters: { courierId: id } }}
      header={
        <Headline
          value={formatNumber(day.held.length)}
          label="شحنة معه الآن"
          figures={[
            { label: "مبلغها", value: formatMoney(amount) },
            ...(day.acceptedCount === null
              ? []
              : [{ label: "وافق على", value: formatNumber(day.acceptedCount) }]),
          ]}
        />
      }
    >
      <NewPhones courierId={id} />
      <UnplacedResults day={day} />
      <CourierDayWork day={day} />
      <HeldPanel day={day} />
    </Page>
  );
}
