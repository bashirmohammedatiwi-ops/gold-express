"use client";

import { EARLY_PAY_PAUSES } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, More, Notice, Panel, PanelTitle } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { merchantEarlyPayQuery } from "@/lib/money-queries";
import { CeilingDialog } from "./ceiling-dialog";
import { EarlyPayFacts } from "./early-pay-work";
import { Suggestion } from "./suggestion";

/** متى يُدفع لهذا التاجر: بعد وصول المال كغيره، أو عند التسليم ضمن سقف */
export function MerchantEarlyPay({ merchantId }: { merchantId: number }) {
  const data = useQuery(merchantEarlyPayQuery(merchantId)).data;
  const [asking, setAsking] = useState(false);
  if (!data) return null;
  const { current, request, suggestion, canRequest, isOpen } = data;
  const shown = request ?? current;
  return (
    <Panel>
      <PanelTitle
        aside={
          canRequest && (
            <Button variant="secondary" onClick={() => setAsking(true)}>
              {current ? "اطلب سقفاً آخر" : "اطلب الدفع عند التسليم"}
            </Button>
          )
        }
      >
        متى يُدفع له
      </PanelTitle>
      <div className="flex flex-col gap-3 px-5 pb-5">
        <p className="flex flex-wrap items-center gap-2.5 text-base">
          {current
            ? `عند التسليم، بسقف ${formatNumber(current.ceiling)} استُعمل منه ${formatNumber(current.used)}`
            : "بعد أن يصل المال إلى الصندوق"}
          {request && <Badge tone="warn">طلب ينتظر الإدارة</Badge>}
        </p>
        {current?.pauseReason && (
          <Notice tone="bad">أوقفه النظام: {EARLY_PAY_PAUSES[current.pauseReason]}</Notice>
        )}
        {!isOpen && (
          <p className="text-muted">الدفع عند التسليم مغلق حتى تحدد الإدارة سقف الشركة.</p>
        )}
        <Suggestion suggestion={suggestion} />
        {shown && (
          <More label="تفاصيل الطلب والقرار">
            <EarlyPayFacts item={shown} />
          </More>
        )}
      </div>
      {asking && (
        <CeilingDialog
          path={`/merchants/${merchantId}/early-pay`}
          title="طلب الدفع عند التسليم"
          description="تقرره الإدارة العامة"
          ceiling={suggestion.ceiling}
          action="أرسل الطلب"
          onClose={() => setAsking(false)}
        />
      )}
    </Panel>
  );
}
