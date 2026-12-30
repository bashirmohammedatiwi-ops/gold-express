"use client";

import type { Reconciliation } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Badge, ListState, LoadMore, Panel, Table, textLink } from "@/components/ui";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { type ReconcileSide, reconciliationsOf } from "./side";

/** «1 إلى 29 كانون الأول 2026». الشهر مرة واحدة إذا كان واحداً، فهو عنوان الشاشة أيضاً */
export function periodText({ from, to }: Pick<Reconciliation, "from" | "to">): string {
  if (from === to) return formatDate(from);
  const isOneMonth = from.slice(0, 7) === to.slice(0, 7);
  return `${isOneMonth ? Number(from.slice(8)) : formatDate(from)} إلى ${formatDate(to)}`;
}

/** الأحدث أولاً. ما بقي فيه فرق لم يُعرف صحيحه يظهر عدده */
export function ReconciliationList({ side }: { side: ReconcileSide }) {
  const query = useInfiniteQuery(reconciliationsOf(side));
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const { words } = side;
  return (
    <Panel>
      {items.length > 0 && (
        <Table
          head={[
            ...["الفترة", "متطابقة", "مختلفة", words.outcomes.missing_here],
            ...[words.outcomes.missing_there, "المتابعة", "من طابقها"],
          ]}
        >
          {items.map((one) => (
            <tr key={one.id}>
              <td>
                <Link href={`${side.screens}/${one.id}`} className={textLink}>
                  {periodText(one)}
                </Link>
                <span className="block text-xs text-muted wrap-anywhere">
                  {one.fileName ?? words.sources[one.source]}
                </span>
              </td>
              <td className="tabular-nums">{formatNumber(one.matched)}</td>
              <td className="tabular-nums">{formatNumber(one.different)}</td>
              <td className="tabular-nums">{formatNumber(one.missingHere)}</td>
              <td className="tabular-nums">{formatNumber(one.missingThere)}</td>
              <td data-beside>
                {one.waiting > 0 ? (
                  <Badge tone="warn">بقي {formatNumber(one.waiting)}</Badge>
                ) : (
                  <Badge tone="good">انتهت</Badge>
                )}
              </td>
              <td>
                {one.byName}
                <span className="block text-xs text-muted">{formatMoment(one.at)}</span>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <ListState
        query={query}
        empty={items.length === 0}
        emptyText="لم يُطابق كشف بعد. ابدأ بآخر كشف، وترى الفروق وسبب كل واحد."
      />
      <LoadMore query={query} />
    </Panel>
  );
}
