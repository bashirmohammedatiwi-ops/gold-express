"use client";

import { WithBranch } from "@/components/with-branch";
import { CashDesk } from "@/features/cash/cash-desk";

export default function CashPage() {
  return (
    <WithBranch title="استلام نقد المندوبين">{(branch) => <CashDesk branch={branch} />}</WithBranch>
  );
}
