import { Dot, More } from "@/components/ui";
import { formatNumber } from "@/lib/format";

interface Shown<Code extends string> {
  code: Code;
  value: number;
  limit: number;
  isMet: boolean;
}

/** شروط بأرقامها. المخالف يظهر، والسليم يُطوى بعدده */
export function ConditionList<Code extends string>({
  conditions,
  labels,
}: {
  conditions: Shown<Code>[];
  labels: Record<Code, string>;
}) {
  const met = conditions.filter(({ isMet }) => isMet);
  const unmet = conditions.filter(({ isMet }) => !isMet);
  const list = (shown: Shown<Code>[]) => (
    <ul>
      {shown.map(({ code, value, limit, isMet }) => (
        <li key={code} className="flex items-center gap-2.5 py-1.5">
          <Dot tone={isMet ? "good" : "bad"} />
          <span className="flex-1">{labels[code]}</span>
          <b className="tabular-nums">{formatNumber(value)}</b>
          <span className="text-xs text-muted">الحد {formatNumber(limit)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      {unmet.length > 0 && list(unmet)}
      {met.length > 0 && (
        <More
          label={`شروط متحققة: ${formatNumber(met.length)} من ${formatNumber(conditions.length)}`}
        >
          {list(met)}
        </More>
      )}
    </>
  );
}
