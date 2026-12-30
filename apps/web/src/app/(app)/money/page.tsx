"use client";

import { CASH_STOPS, type CashStop, can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Button, ListState, Notice, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { CashLine, CashTotal } from "@/features/cash/cash-line";
import { useFilters } from "@/lib/filters";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { cashLineQuery } from "@/lib/money-queries";
import { cashBranch, useMoneyReader } from "@/lib/money-reader";
import { useMe } from "@/lib/queries";

/** أين كل دينار الآن، ومن يحمله ومنذ متى */
export default function MoneyPage() {
  const [filters, setFilters] = useFilters("branchId");
  const reader = useMoneyReader();
  const branchId = cashBranch(reader.me, filters.branchId);
  const allowed = !!reader.scope && can(reader.me, "money.read");
  const query = useQuery({
    ...cashLineQuery(branchId ?? "", reader),
    enabled: allowed && branchId !== null,
  });
  if (!allowed || branchId === null)
    return (
      <Page title="أين النقد">
        <Notice tone="warn">
          <p role="alert">
            {allowed
              ? "الفرع في الرابط غير متاح ضمن نطاقك."
              : "تعذّر التحقق من صلاحية قراءة الحسابات."}
          </p>
          {allowed && <Button onClick={() => setFilters({ branchId: "" })}>إزالة الفلتر</Button>}
        </Notice>
      </Page>
    );
  const stops = query.isSuccess ? query.data : undefined;
  return (
    <Page
      title="أين النقد"
      download={stops ? { name: "cash-line", filters: { branchId } } : undefined}
      actions={<BranchFilter value={branchId} onChange={(branchId) => setFilters({ branchId })} />}
      header={stops && <CashTotal stops={stops} />}
    >
      {stops ? (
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
          <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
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
            key={JSON.stringify([userId, branchName])}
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
