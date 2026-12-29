"use client";

import { type ClosingRow, differencesList } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ListState, LoadMore, Panel, PanelTitle, Table } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { listQuery } from "@/lib/work-queries";

/** إقفالات نقده التي بقي فيها فرق بعد العدّ. ما لم يُعدّ بعد ليس فيها */
export function CashDifferences({
  filters,
  courierId,
}: {
  filters: { from: string; to: string; branchId: string };
  courierId: string;
}) {
  const query = useInfiniteQuery(
    listQuery<ClosingRow>("cash-closings", differencesList(filters, courierId)),
  );
  const rows = query.data?.pages.flatMap(({ items }) => items);
  return (
    <Panel id="differences">
      <PanelTitle>فروق نقده</PanelTitle>
      {rows && rows.length > 0 && (
        <Table head={["يوم العدّ", "الفرع", "عدّه", "الفرق"]}>
          {rows.map(({ id, closedAt, branchName, cashierName, difference }) => (
            <tr key={id}>
              <td className="font-semibold">{formatDate(closedAt)}</td>
              <td>{branchName}</td>
              <td>{cashierName}</td>
              <td className="tabular-nums">
                {difference < 0 ? "نقص" : "زيادة"} {formatMoney(Math.abs(difference))}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <LoadMore query={query} />
      <ListState
        query={query}
        empty={rows?.length === 0}
        emptyText="لا فرق في نقده في هذه الأيام."
      />
    </Panel>
  );
}
