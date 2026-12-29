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
  const long = couriers.filter((courier) => courier.heldLong > 0);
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
      {long.length > 0 && (
        <div className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control bg-sand p-3">
          <div>
            <b className="block">
              {counted(
                long.reduce((sum, c) => sum + c.heldLong, 0),
                "shipment",
              )}{" "}
              تجاوزت {counted(couriers[0]?.longHours ?? 0, "hour", "object")}
            </b>
            <span className="text-sm text-muted">عدد المندوبين · {formatNumber(long.length)}</span>
          </div>
          <ButtonLink href={`/couriers?branchId=${branchId}&focus=long`}>
            متابعة العهد المتأخرة
          </ButtonLink>
        </div>
      )}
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
