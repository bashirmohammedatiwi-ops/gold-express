"use client";

import { CASH_STOPS, type CashStop, can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { ListState, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { CashLine, CashTotal } from "@/features/cash/cash-line";
import { useFilters } from "@/lib/filters";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { cashLineQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** أين كل دينار الآن، ومن يحمله ومنذ متى */
export default function MoneyPage() {
  const [filters, setFilters] = useFilters("branchId");
  const query = useQuery(cashLineQuery(filters.branchId));
  const stops = query.data ?? [];
  return (
    <Page
      title="أين النقد"
      download={{ name: "cash-line", filters }}
      actions={
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      }
      header={query.data && <CashTotal stops={stops} />}
    >
      {query.data ? (
        <>
          <CashLine stops={stops} />
          <div className="grid items-start gap-4.5 lg:grid-cols-2">
            {stops.map((stop) => (
              <Holders key={stop.code} stop={stop} />
            ))}
          </div>
        </>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

function Holders({ stop: { code, count, holders } }: { stop: CashStop }) {
  // يوم المندوب يقول من أين جاء ما عليه
  const me = useMe();
  const opens = can(me, "branches.read") && code === "couriers";
  if (holders.length === 0) return null;
  return (
    <Panel>
      <PanelTitle
        aside={
          count > holders.length && (
            <span className="text-xs text-muted">
              أول {formatNumber(holders.length)} من {formatNumber(count)}
            </span>
          )
        }
      >
        {CASH_STOPS[code]}
      </PanelTitle>
      <Rows>
        {holders.map(({ userId, name, branchName, amount, since }) => (
          <Row
            key={userId}
            href={opens ? `/couriers/${userId}` : undefined}
            title={name}
            detail={[me.scope !== "branch" && branchName, since && `أقدمه ${formatMoment(since)}`]
              .filter(Boolean)
              .join("، ")}
            aside={<b className="tabular-nums">{amountText(amount)}</b>}
          />
        ))}
      </Rows>
    </Panel>
  );
}
