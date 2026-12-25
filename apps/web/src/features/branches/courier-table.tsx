"use client";

import { useQuery } from "@tanstack/react-query";
import { ListState, OpenLink, Panel, PanelTitle, Table } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { couriersQuery } from "@/lib/queries";

export function CourierTable({ branchId }: { branchId: number }) {
  const query = useQuery(couriersQuery(branchId));
  const couriers = query.data ?? [];
  return (
    <Panel>
      <PanelTitle>المندوبون الآن</PanelTitle>
      {couriers.length > 0 && (
        <Table head={["المندوب", "بعهدته الآن", "سلّم اليوم", "قبض اليوم (د.ع)", ""]}>
          {couriers.map((courier) => (
            <tr key={courier.id}>
              <td>
                <span className="block font-semibold">{courier.fullName}</span>
                <span dir="ltr" className="text-xs text-muted tabular-nums">
                  {courier.phone}
                </span>
              </td>
              <td className="tabular-nums">{formatNumber(courier.holding)}</td>
              <td className="tabular-nums">{formatNumber(courier.deliveredToday)}</td>
              <td className="tabular-nums">{formatNumber(courier.collectedToday)}</td>
              <td className="text-end">
                <OpenLink
                  href={`/shipments?courierId=${courier.id}`}
                  label={`شحنات ${courier.fullName}`}
                />
              </td>
            </tr>
          ))}
        </Table>
      )}
      <ListState
        query={query}
        empty={couriers.length === 0}
        emptyText="لا يوجد مندوب في هذا الفرع بعد."
      />
    </Panel>
  );
}
