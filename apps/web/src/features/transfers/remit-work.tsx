"use client";

import { can, type TransferDetail } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  BigAmount,
  Button,
  FormError,
  ListState,
  More,
  Notice,
  Panel,
  WorkPanel,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { remitPlanQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";
import { useMe, useSave } from "@/lib/queries";
import { RequiredSums } from "./required-sums";
import { TransferWork } from "./transfer-work";

/** توريد الفرع: يعتمده المدير، ثم يعدّه المحاسب ويختمه ويرسله */
export function RemitWork({ branchId }: { branchId: number }) {
  const me = useMe();
  const query = useQuery(remitPlanQuery(branchId, useMoneyReader()));
  const expectedUserId = useMe().id;
  const approve = useSave(() =>
    api<TransferDetail>("/cash-transfers", {
      expectedUserId,
      method: "POST",
      body: { kind: "remit", branchId },
    }),
  );
  const plan = query.isSuccess ? query.data : undefined;
  if (!plan) {
    return (
      <Panel>
        <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
      </Panel>
    );
  }
  if (plan.openTransferId !== null)
    return <TransferWork key={plan.openTransferId} id={plan.openTransferId} />;
  const mayApprove = can(me, "cash.approve");
  return (
    <WorkPanel
      actions={
        mayApprove && (
          <Button
            size="main"
            variant="gold"
            disabled={plan.required === 0}
            busy={approve.isPending}
            onClick={() => approve.mutate(undefined)}
          >
            اعتمد التوريد
          </Button>
        )
      }
    >
      {plan.sums && plan.required !== null ? (
        <>
          <BigAmount label="على الفرع أن يورّد">{formatNumber(plan.required)}</BigAmount>
          <More label="كيف حُسب؟">
            <RequiredSums sums={plan.sums} required={plan.required} />
          </More>
        </>
      ) : (
        <p className="text-lg font-bold">لم يعتمد المدير توريداً جديداً بعد</p>
      )}
      {plan.isOverLimit && <Notice tone="warn">نقد الفرع فوق الحد المسموح. ورّده اليوم.</Notice>}
      <p className="text-muted">
        {plan.lastSentAt ? `آخر توريد خرج ${formatMoment(plan.lastSentAt)}` : "لا توريد سابق"}
      </p>
      <FormError error={approve.error} />
    </WorkPanel>
  );
}
