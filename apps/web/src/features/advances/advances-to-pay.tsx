"use client";

import { can } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { formatDeadline, formatNumber } from "@/lib/format";
import { advancesQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** سلف وافقت عليها الإدارة وتنتظر صندوق المحاسب. نادرة، فلا تظهر إلا إذا وُجدت */
export function AdvancesToPay({ branchId }: { branchId: string }) {
  const me = useMe();
  const { data } = useInfiniteQuery({
    ...advancesQuery({ view: "approved", ...(branchId && { branchId }) }),
    enabled: can(me, "payouts.prepare") && can(me, "cash.receive"),
  });
  const waiting = data?.pages.flatMap(({ items }) => items) ?? [];
  if (waiting.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>سلف تنتظر الصرف</PanelTitle>
      <Rows>
        {waiting.map(({ id, merchantId, merchantName, amount, payBy }) => (
          <Row
            key={id}
            href={`/merchants/${merchantId}/money`}
            title={`${merchantName}، ${formatNumber(amount)}`}
            detail={payBy ? formatDeadline(payBy) : ""}
          />
        ))}
      </Rows>
    </Panel>
  );
}
