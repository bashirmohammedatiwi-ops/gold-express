import {
  EARLY_PAY_CONDITIONS,
  EARLY_PAY_VERDICT_LABELS,
  type MerchantEarlyPay,
} from "@dahab/shared";
import { ConditionList } from "@/components/condition-list";
import { Notice } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** رأي النظام وسببه. القرار للإدارة */
export const Suggestion = ({
  suggestion: { verdict, conditions, ceiling },
}: {
  suggestion: MerchantEarlyPay["suggestion"];
}) => (
  <div className="flex flex-col gap-2">
    <Notice tone={verdict === "suitable" ? "good" : "warn"}>
      <b>رأي النظام: {EARLY_PAY_VERDICT_LABELS[verdict]}</b>
      {verdict === "suitable" && `، بسقف ${formatNumber(ceiling)}`}
    </Notice>
    <ConditionList conditions={conditions} labels={EARLY_PAY_CONDITIONS} />
  </div>
);
