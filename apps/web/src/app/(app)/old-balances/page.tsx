"use client";

import { useQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { MoneyTabs } from "@/features/cash/money-tabs";
import { MovesPanel } from "@/features/old-balances/moves-panel";
import { StatementsPanel } from "@/features/old-balances/statements-panel";
import { useFilters } from "@/lib/filters";
import { openingsQuery } from "@/lib/opening-queries";
import { useMe } from "@/lib/queries";

/** بعد نقل الفرع: من وافق من التجار على رصيده القديم، وما يُصحح أو يُضاف بعده */
export default function OldBalancesPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId");
  const branchId = me.branchId ?? (Number(filters.branchId) || null);
  const openings = useQuery(openingsQuery).data ?? [];
  const opening = openings.find((one) => one.branchId === branchId && one.status === "approved");
  return (
    <Page
      narrow
      title="الرصيد القديم"
      description="ما نُقل من النظام القديم، وما يُصحح فيه"
      header={<MoneyTabs />}
      download={{ name: "opening-moves", filters: { branchId } }}
      actions={
        <BranchFilter
          value={filters.branchId}
          onChange={(chosen) => setFilters({ branchId: chosen })}
        />
      }
    >
      <MovesPanel branchId={branchId} isMoved={opening !== undefined} />
      {opening && <StatementsPanel openingId={opening.id} />}
    </Page>
  );
}
