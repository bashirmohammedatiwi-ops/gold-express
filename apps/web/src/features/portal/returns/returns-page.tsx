"use client";

import { counted, type OwnShipmentSummary } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Headline, ListState, LoadMore, Notice, Panel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { ConfirmAsk } from "../handover/confirm-ask";
import { PastHandovers, ToCheck } from "../handover/handover-rows";
import { OrderTable } from "../orders/order-table";
import { orderCountsQuery, ordersQuery } from "../orders/queries";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { handoverWorkQuery } from "../shell/waiting";

const isReady = ({ next }: OwnShipmentSummary): boolean => next?.step === "collect";

/** ما لم يستلمه الزبون: أين هو الآن، ومتى يصل صاحبه، وما وصله وأكّده */
export function ReturnsPage() {
  const handsOver = useCan("shipments.handover");
  const work = useQuery({ ...handoverWorkQuery, enabled: handsOver }).data;
  const counts = useQuery(orderCountsQuery).data;
  const query = useInfiniteQuery(ordersQuery({ place: "back" }));
  const orders = query.data?.pages.flatMap((page) => page.items) ?? [];
  const confirms = work?.confirms.filter(({ kind }) => kind === "return") ?? [];
  const ready = orders.filter(isReady).length;
  return (
    <PortalPage
      title="الراجع"
      description="ما لم يستلمه الزبون"
      header={
        <div className="pb-5">
          <Headline value={counts ? formatNumber(counts.returning) : "…"} label="راجع إليك الآن" />
        </div>
      }
    >
      {confirms.map((row, index) => (
        <ConfirmAsk key={row.id} row={row} isFirst={index === 0} />
      ))}
      {ready > 0 && (
        <Notice tone="warn">
          في فرعنا الآن {counted(ready, "request")}
          {ready === 1
            ? ". تستلمه منه، أو يحمله إليك المندوب."
            : ". تستلمها منه، أو يحملها إليك المندوب."}
        </Notice>
      )}
      {handsOver && <ToCheck rows={work?.toCheck ?? []} />}
      <Panel>
        {orders.length > 0 && <OrderTable orders={orders} />}
        <ListState query={query} empty={orders.length === 0} emptyText="لا شيء راجع إليك الآن." />
        <LoadMore query={query} />
      </Panel>
      {handsOver && (
        <PastHandovers kind="return" title="رواجع وصلتك من قبل" above={work?.toCheck} />
      )}
    </PortalPage>
  );
}
