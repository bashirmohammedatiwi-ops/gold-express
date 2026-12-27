"use client";

import { WithBranch } from "@/components/with-branch";
import { BranchTabs } from "@/features/branches/branch-tabs";
import { CouriersBoard } from "@/features/couriers/couriers-board";

export default function CouriersPage() {
  return (
    <WithBranch title="المندوبون" header={<BranchTabs />}>
      {(branch) => <CouriersBoard branch={branch} />}
    </WithBranch>
  );
}
