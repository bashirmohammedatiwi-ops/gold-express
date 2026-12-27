"use client";

import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { WithBranch } from "@/components/with-branch";
import { StoreCarriers } from "@/features/carriers/store-carriers";
import { WaitingChanges } from "@/features/changes/waiting-changes";
import { StoreWorkList } from "@/features/store/store-work-list";
import { WaitingTransfers } from "@/features/transfers/waiting-transfers";
import { STORE_TABS } from "@/lib/nav-tabs";

const TABS = <SectionTabs label="شاشات العمليات" tabs={STORE_TABS} />;

export default function StorePage() {
  return (
    <WithBranch title="عمل المخزن" header={TABS}>
      {({ id, name, back }) => (
        <Page
          narrow
          title="عمل المخزن"
          description={name}
          {...(back && { back })}
          header={TABS}
          download={{ name: "store-work", filters: { branchId: id } }}
        >
          <WaitingTransfers branchId={id} />
          <WaitingChanges branchId={id} />
          <StoreWorkList branchId={id} />
          <StoreCarriers branchId={id} />
        </Page>
      )}
    </WithBranch>
  );
}
