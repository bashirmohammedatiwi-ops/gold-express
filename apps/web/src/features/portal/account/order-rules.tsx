"use client";

import { LEAST_PERCENT, type MerchantRules, MOST_PERCENT } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  CheckLine,
  FormError,
  fieldErrors,
  ListState,
  Panel,
  PanelTitle,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { own, send } from "../api";

const rulesQuery = queryOptions({
  queryKey: ["own-rules"],
  queryFn: () => own<MerchantRules>("/rules"),
});

/** يكتبها صاحب الحساب مرة، فلا يتوقف طلب على مكالمة */
export function OrderRules() {
  const query = useQuery(rulesQuery);
  return (
    <Panel>
      <PanelTitle>قواعد طلباتك</PanelTitle>
      {query.data ? (
        <RulesForm rules={query.data} />
      ) : (
        <ListState query={query} empty={false} emptyText="" />
      )}
    </Panel>
  );
}

/** ما نقترحه أول مرة */
const USUAL_PERCENT = 90;
const EXAMPLE = 50_000;

function RulesForm({ rules }: { rules: MerchantRules }) {
  const [allowOpen, setAllowOpen] = useState(rules.allowOpen);
  const [allowPartial, setAllowPartial] = useState(rules.allowPartial);
  const [agrees, setAgrees] = useState(rules.minPercent !== null);
  const [percent, setPercent] = useState(String(rules.minPercent ?? USUAL_PERCENT));
  const save = useSave((body: MerchantRules) => send("/rules", body, "PUT"));
  const least = Math.floor((EXAMPLE * Number(percent)) / 100);
  return (
    <form
      className="grid gap-3 px-5 pb-5"
      onSubmit={(event) => {
        formObject(event);
        save.mutate({ allowOpen, allowPartial, minPercent: agrees ? Number(percent) : null });
      }}
    >
      <CheckLine checked={allowOpen} onChange={setAllowOpen}>
        يفتح الزبون الطرد قبل أن يدفع
        <span className="block text-xs text-muted">لكل طلب جديد، وتغيّره في الطلب نفسه</span>
      </CheckLine>
      <CheckLine checked={allowPartial} onChange={setAllowPartial}>
        يأخذ الزبون قسماً ويعيد الباقي
        <span className="block text-xs text-muted">بأسعار القطع التي تكتبها</span>
      </CheckLine>
      <CheckLine checked={agrees} onChange={setAgrees}>
        نوافق عنك على تخفيض بسيط
        <span className="block text-xs text-muted">لا يعرف حدّه المندوب ولا موظفوك</span>
      </CheckLine>
      {agrees && (
        <div className="sm:max-w-sm">
          <TextField
            label="أقل ما تقبله من مبلغ الطلب (%)"
            type="number"
            inputMode="numeric"
            min={LEAST_PERCENT}
            max={MOST_PERCENT}
            required
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
            hint={`طلب مبلغه ${formatNumber(EXAMPLE)} نقبل فيه ${formatNumber(least)}. مرة واحدة لكل طلب`}
            error={fieldErrors(save.error).minPercent}
          />
        </div>
      )}
      <FormError error={save.error} />
      <div className="flex items-center gap-3">
        <Button type="submit" busy={save.isPending}>
          احفظ القواعد
        </Button>
        {save.isSuccess && (
          <p role="status" className="text-good">
            حُفظت
          </p>
        )}
      </div>
    </form>
  );
}
