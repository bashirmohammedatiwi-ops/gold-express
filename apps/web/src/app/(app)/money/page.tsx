"use client";

import { CASH_STOPS, type CashStop } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { ListState, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { CashLine } from "@/features/cash/cash-line";
import { MoneyTabs } from "@/features/cash/money-tabs";
import { useFilters } from "@/lib/filters";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { cashLineQuery } from "@/lib/money-queries";

/** أين كل دينار الآن، ومن يحمله ومنذ متى */
export default function MoneyPage() {
  const [filters, setFilters] = useFilters("branchId");
  const query = useQuery(cashLineQuery(filters.branchId));
  const stops = query.data ?? [];
  return (
    <Page
      title="أين النقد"
      description={query.data && totalText(stops)}
      download={{ name: "cash-line", filters }}
      actions={
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      }
      header={
        <>
          <MoneyTabs />
          {query.data && <CashLine stops={stops} />}
        </>
      }
    >
      {query.data ? (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          {stops.map((stop) => (
            <Holders key={stop.code} stop={stop} />
          ))}
        </div>
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

/** المجموع يكشف ما أُخفي منه، فلا يظهر معه */
function totalText(stops: CashStop[]): string {
  if (stops.some(({ amount }) => amount === null)) return "نقد المندوبين يظهر بعد عدّه";
  const total = stops.reduce((sum, { amount }) => sum + (amount ?? 0), 0);
  return `${formatNumber(total)} د.ع بيد موظفينا الآن`;
}

function Holders({ stop: { code, count, holders } }: { stop: CashStop }) {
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
            title={name}
            detail={[branchName, since && `أقدمه ${formatMoment(since)}`]
              .filter(Boolean)
              .join("، ")}
            aside={<b className="tabular-nums">{amountText(amount)}</b>}
          />
        ))}
      </Rows>
    </Panel>
  );
}
