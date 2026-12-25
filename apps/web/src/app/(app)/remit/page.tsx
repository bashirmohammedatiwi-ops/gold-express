"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Button } from "@/components/ui";
import { FlagsPanel } from "@/features/cash/flags-panel";
import { MoneyTabs } from "@/features/cash/money-tabs";
import { FundDialog } from "@/features/transfers/fund-dialog";
import { RemitBranches } from "@/features/transfers/remit-branches";
import { RemitWork } from "@/features/transfers/remit-work";
import { TransferList } from "@/features/transfers/transfer-list";
import { useFilters } from "@/lib/filters";
import { remitPlanQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** الفرع يورّد من هنا، والإدارة تستلم وتموّل وترى ما في الطريق */
export default function RemitPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId");
  const [funding, setFunding] = useState(false);
  const branchId = me.branchId ?? (Number(filters.branchId) || null);
  // المفتوح يظهر كاملاً في الأعلى
  const plan = useQuery({ ...remitPlanQuery(branchId ?? 0), enabled: branchId !== null }).data;
  const opened = plan?.openTransferId ? [plan.openTransferId] : [];
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  return (
    <Page
      narrow={branchId !== null}
      title="توريد اليوم"
      header={<MoneyTabs />}
      download={{ name: "cash-transfers", filters: inBranch }}
      actions={
        <>
          <BranchFilter
            value={filters.branchId}
            onChange={(chosen) => setFilters({ branchId: chosen })}
          />
          {me.scope === "company" && can(me, "cash.approve") && (
            <Button variant="secondary" onClick={() => setFunding(true)}>
              موّل فرعاً
            </Button>
          )}
        </>
      }
    >
      {branchId === null && <RemitBranches />}
      {branchId !== null && (
        <>
          <RemitWork branchId={branchId} />
          <FlagsPanel branchId={branchId} />
        </>
      )}
      <TransferList
        title="لم يصل بعد"
        filters={{ ...inBranch, open: "true" }}
        emptyText="لا نقد في الطريق."
        hidden={opened}
      />
      <TransferList
        title="وصل"
        filters={{ ...inBranch, open: "false" }}
        emptyText="لم يصل نقد بعد."
      />
      {funding && <FundDialog onClose={() => setFunding(false)} />}
    </Page>
  );
}
