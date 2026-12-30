"use client";

import { can, HANDOVER_KINDS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { use } from "react";
import { Facts } from "@/components/facts";
import { Page } from "@/components/page";
import { ListState, Notice, Panel } from "@/components/ui";
import { HandoverActions } from "@/features/handovers/handover-actions";
import { HandoverItems } from "@/features/handovers/handover-items";
import { confirmerOf, HandoverBadge } from "@/features/handovers/handover-status";
import { formatMoment, formatNumber } from "@/lib/format";
import { meQuery, useMe } from "@/lib/queries";
import { handoverQuery } from "@/lib/work-queries";

const BACK = { href: "/handovers", label: "رجوع إلى كشوف العد" };

export default function HandoverPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number(use(params).id);
  const me = useMe();
  const cover = useQuery(meQuery).data?.cover?.id;
  const reader =
    can(me, "branches.read") || can(me, "couriers.supervise") || can(me, "shipments.store");
  const allowed = (reader || can(me, "shipments.carry")) && Number.isSafeInteger(id) && id > 0;
  const scope = JSON.stringify([me.id, cover, me.scope, me.branchId, me.regionId, me.permissions]);
  const base = handoverQuery(id);
  const query = useQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled: allowed,
    retry: false,
    refetchOnMount: "always",
  });
  const handover =
    query.isSuccess && query.isFetchedAfterMount && !query.isPlaceholderData
      ? query.data
      : undefined;
  if (
    !allowed ||
    (handover &&
      (handover.id !== id || (me.scope === "branch" && handover.branchId !== me.branchId)))
  )
    return (
      <Page title="كشف غير متاح" description="تحقق من رقم الكشف وفرع العمل.">
        {null}
      </Page>
    );
  if (!handover) {
    return (
      <Page title={`كشف ${id}`} back={BACK}>
        <Panel>
          <ListState
            query={{ error: query.error, refetch: query.refetch, isPending: !query.isError }}
            empty={false}
            emptyText=""
          />
        </Panel>
      </Page>
    );
  }
  const { kind, merchantName, storeName, note, items, left } = handover;
  return (
    <Page
      title={`${HANDOVER_KINDS[kind]}: ${merchantName}`}
      back={BACK}
      description={
        <>
          كشف {id}
          {storeName && `، ${storeName}`} <HandoverBadge handover={handover} />
        </>
      }
      {...(reader && { download: { name: "handover" as const, filters: { id } } })}
    >
      <HandoverActions
        key={JSON.stringify([
          scope,
          id,
          handover.status,
          handover.courierId,
          handover.count,
          items.map((item) => item.number),
        ])}
        handover={handover}
      />
      {note && <Notice tone="warn">{note}</Notice>}
      <Panel>
        <Facts
          items={[
            ["عدد الشحنات", formatNumber(handover.count)],
            ["المندوب", handover.courierName ?? "يُستلم في الفرع"],
            ["بدأه", `${handover.openedByName}، ${formatMoment(handover.openedAt)}`],
            ["أكده", confirmerOf(handover) ?? "لم يؤكده أحد بعد"],
          ]}
        />
      </Panel>
      <HandoverItems title="الشحنات" items={items} />
      {left.length > 0 && <HandoverItems title="بقيت عند التاجر" items={left} />}
    </Page>
  );
}
