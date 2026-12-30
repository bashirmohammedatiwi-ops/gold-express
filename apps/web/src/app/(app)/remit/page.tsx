"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Button } from "@/components/ui";
import { FlagsPanel } from "@/features/cash/flags-panel";
import { FundDialog } from "@/features/transfers/fund-dialog";
import { RemitBranches, RemitTotals } from "@/features/transfers/remit-branches";
import { RemitWork } from "@/features/transfers/remit-work";
import { TransferList } from "@/features/transfers/transfer-list";
import { useFilters } from "@/lib/filters";
import { remitPlanQuery } from "@/lib/money-queries";
import { cashBranch, useMoneyReader } from "@/lib/money-reader";

/** الفرع يورّد من هنا، والإدارة تستلم وتموّل وترى ما في الطريق */
export default function RemitPage() {
  const reader = useMoneyReader();
  const { me } = reader;
  const [filters, setFilters] = useFilters("branchId");
  const [funding, setFunding] = useState(false);
  const filter = cashBranch(me, filters.branchId);
  const branchId = me.branchId ?? (filter ? Number(filter) : null);
  // المفتوح يظهر كاملاً في الأعلى
  const query = useQuery({
    ...remitPlanQuery(branchId ?? 0, reader),
    enabled: !!reader.scope && filter !== null && branchId !== null,
  });
  if (!reader.scope || filter === null)
    return (
      <Page title="التوريد">
        <p role="alert">تعذّر التحقق من نطاق الفرع.</p>
        <Button onClick={() => setFilters({ branchId: "" })}>إزالة الفلتر</Button>
      </Page>
    );
  const plan = query.isSuccess ? query.data : undefined;
  const ready = branchId === null || query.isSuccess;
  const opened = plan?.openTransferId ? [plan.openTransferId] : [];
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  return (
    <Page
      narrow={branchId !== null}
      title="التوريد"
      download={ready ? { name: "cash-transfers", filters: inBranch } : undefined}
      header={branchId === null && <RemitTotals />}
      actions={
        <>
          <BranchFilter value={filter} onChange={(chosen) => setFilters({ branchId: chosen })} />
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
          <RemitWork key={JSON.stringify([reader.scope, branchId])} branchId={branchId} />
          {ready && (
            <FlagsPanel key={JSON.stringify([reader.scope, branchId])} branchId={branchId} />
          )}
        </>
      )}
      {ready && (
        <>
          <TransferList
            title="لم يصل بعد"
            filters={{ ...inBranch, open: "true" }}
            hidden={opened}
          />
          <TransferList
            title="وصل"
            filters={{ ...inBranch, open: "false" }}
            emptyText="لم يصل نقد بعد."
          />
        </>
      )}
      {funding && <FundDialog onClose={() => setFunding(false)} />}
    </Page>
  );
}
