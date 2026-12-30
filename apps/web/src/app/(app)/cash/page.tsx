"use client";

import { Page } from "@/components/page";
import { WithBranch } from "@/components/with-branch";
import { CashDesk } from "@/features/cash/cash-desk";
import { seesDesk, useMoneyReader } from "@/lib/money-reader";

export default function CashPage() {
  const { scope, me } = useMoneyReader();
  if (!scope || !seesDesk(me))
    return (
      <Page title="حسابات المندوبين">
        <p role="alert">تعذّر التحقق من صلاحية استلام النقد.</p>
      </Page>
    );
  return (
    <WithBranch title="حسابات المندوبين">{(branch) => <CashDesk branch={branch} />}</WithBranch>
  );
}
