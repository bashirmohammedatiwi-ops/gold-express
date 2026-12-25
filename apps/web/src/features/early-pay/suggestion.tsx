import {
  EARLY_PAY_CONDITIONS,
  EARLY_PAY_VERDICT_LABELS,
  type MerchantEarlyPay,
} from "@dahab/shared";
import { Dot, More, Notice } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** رأي النظام وسببه. المخالف يظهر، والسليم يُطوى بعدده. القرار للإدارة */
export function Suggestion({
  suggestion: { verdict, conditions, ceiling },
}: {
  suggestion: MerchantEarlyPay["suggestion"];
}) {
  const met = conditions.filter(({ isMet }) => isMet);
  const unmet = conditions.filter(({ isMet }) => !isMet);
  const list = (shown: typeof conditions) => (
    <ul>
      {shown.map(({ code, value, limit, isMet }) => (
        <li key={code} className="flex items-center gap-2.5 py-1.5">
          <Dot tone={isMet ? "good" : "bad"} />
          <span className="flex-1">{EARLY_PAY_CONDITIONS[code]}</span>
          <b className="tabular-nums">{formatNumber(value)}</b>
          <span className="text-xs text-muted">الحد {formatNumber(limit)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-2">
      <Notice tone={verdict === "suitable" ? "good" : "warn"}>
        <b>رأي النظام: {EARLY_PAY_VERDICT_LABELS[verdict]}</b>
        {verdict === "suitable" && `، بسقف ${formatNumber(ceiling)}`}
      </Notice>
      {unmet.length > 0 && list(unmet)}
      {met.length > 0 && (
        <More
          label={`شروط متحققة: ${formatNumber(met.length)} من ${formatNumber(conditions.length)}`}
        >
          {list(met)}
        </More>
      )}
    </div>
  );
}
