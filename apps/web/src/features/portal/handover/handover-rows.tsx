"use client";

import type { HandoverKind, OwnHandoverRow } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Dot, ListState, LoadMore, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { ownHandoversQuery } from "./queries";

/** ما انتهى. وما لم ينتهِ فوقها ومعه زره، فلا يُكتب هنا مرة ثانية */
const ENDED: Partial<Record<OwnHandoverRow["status"], string>> = {
  done: "أُكّدت",
  cancelled: "أُلغيت",
};

/** الكشوف السابقة، سند لكل عدد خرج من يده أو رجع إليها */
export function PastHandovers({
  kind,
  title,
  above = [],
}: {
  kind: HandoverKind;
  title: string;
  /** ما يراجعه الآن فوق هذه القائمة */
  above?: readonly OwnHandoverRow[];
}) {
  const query = useInfiniteQuery(ownHandoversQuery(kind));
  const rows = (query.data?.pages.flatMap((page) => page.items) ?? []).filter(
    ({ id, status }) => ENDED[status] && !above.some((one) => one.id === id),
  );
  if (query.data && rows.length === 0 && !query.hasNextPage) return null;
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <ListState query={query} empty={false} emptyText="" />
      {rows.length > 0 && (
        <Rows>
          {rows.map((row) => (
            <Row
              key={row.id}
              href={`/handover/${row.id}`}
              mark={<Dot tone={row.status === "done" ? "good" : "none"} />}
              title={`${formatNumber(row.count)} · ${formatMoment(row.at)}`}
              detail={[
                ENDED[row.status],
                row.confirmedByName,
                row.courierName ? `المندوب ${row.courierName}` : "من الفرع",
                row.storeName,
              ]
                .filter(Boolean)
                .join("، ")}
            />
          ))}
        </Rows>
      )}
      <LoadMore query={query} />
    </Panel>
  );
}

/** رواجع كتب موظفنا اسم من استلمها. يراجعها صاحبها ما دام له أن يعترض */
export const ToCheck = ({ rows }: { rows: readonly OwnHandoverRow[] }) =>
  rows.length > 0 && (
    <Panel>
      <PanelTitle>رواجع استُلمت بلا تأكيدك</PanelTitle>
      <Rows>
        {rows.map((row) => (
          <Row
            key={row.id}
            href={`/handover/${row.id}`}
            mark={<Dot tone="warn" />}
            title={`${formatNumber(row.count)} استلمها ${row.confirmedByName}`}
            detail={`راجعها، وإذا نقص منها شيء فأخبرنا قبل ${row.objectBy ? formatMoment(row.objectBy) : ""}`}
          />
        ))}
      </Rows>
    </Panel>
  );
