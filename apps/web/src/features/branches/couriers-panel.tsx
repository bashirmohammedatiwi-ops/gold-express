"use client";

import { counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ButtonLink, ListState, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { awaitsClosing, CourierBadge, isOverdue } from "@/features/couriers/courier-state";
import { formatNumber } from "@/lib/format";
import { courierRowsQuery } from "@/lib/work-queries";

const SHOWN = 6;

/** من يحتاج متابعة أولاً: من لم يُقفل يومه السابق، ثم الأكثر عهدة */
export function CouriersPanel({ branchId }: { branchId: number }) {
  const query = useQuery(courierRowsQuery(branchId));
  const couriers = query.data ?? [];
  const first = couriers
    .toSorted(
      (a, b) =>
        Number(isOverdue(b)) - Number(isOverdue(a)) ||
        Number(awaitsClosing(b)) - Number(awaitsClosing(a)) ||
        b.held - a.held,
    )
    .slice(0, SHOWN);
  return (
    <Panel>
      <PanelTitle
        aside={
          <ButtonLink href={`/couriers?branchId=${branchId}`}>
            كل المندوبين {formatNumber(couriers.length)}
          </ButtonLink>
        }
      >
        المندوبون
      </PanelTitle>
      <Rows>
        {first.map((courier) => (
          <Row
            key={courier.courierId}
            href={`/couriers/${courier.courierId}`}
            title={courier.courierName}
            detail={`معه ${counted(courier.held, "shipment")}`}
            aside={<CourierBadge courier={courier} />}
          />
        ))}
      </Rows>
      <ListState
        query={query}
        empty={couriers.length === 0}
        emptyText="لا يوجد مندوب في هذا الفرع بعد."
      />
    </Panel>
  );
}
