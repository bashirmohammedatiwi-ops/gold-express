"use client";

import { DAY_STATE_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Page } from "@/components/page";
import { ButtonLink, Headline, ListState, Panel } from "@/components/ui";
import { CourierDayView } from "@/features/couriers/courier-day-view";
import { formatDate, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";
import { courierDayQuery } from "@/lib/work-queries";

/** يوم مندوب واحد: ما معه، وما ينقص حتى ينتهي، ثم تأكيد الشاهد */
export default function CourierDayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const me = useMe();
  const query = useQuery(courierDayQuery(id));
  const { data: day } = query;
  const back =
    day && !worksAt(me, day.branchId, "couriers.witness")
      ? { href: `/couriers?branchId=${day.branchId}`, label: "رجوع إلى المندوبين" }
      : { href: "/closing", label: "رجوع إلى شاشة رجوع المندوبين" };
  if (!day) {
    return (
      <Page narrow title="يوم المندوب" back={back}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  const returning = day.held.filter(({ mustReturn }) => mustReturn !== null).length;
  return (
    <Page
      title={day.courierName}
      back={back}
      description={`${day.branchName}، ${formatDate(day.day)}، ${DAY_STATE_LABELS[day.state]}`}
      actions={<ButtonLink href={`/manifests?courierId=${id}`}>سجل خروجه</ButtonLink>}
      download={{ name: "courier-day", filters: { courierId: id } }}
      header={
        <Headline
          value={formatNumber(day.held.length)}
          label="شحنة معه الآن"
          figures={[
            { label: "تعود إلى المخزن", value: formatNumber(returning) },
            ...(day.acceptedCount === null
              ? []
              : [{ label: "وافق على", value: formatNumber(day.acceptedCount) }]),
          ]}
        />
      }
    >
      <CourierDayView day={day} back={`/couriers/${id}`} />
    </Page>
  );
}
