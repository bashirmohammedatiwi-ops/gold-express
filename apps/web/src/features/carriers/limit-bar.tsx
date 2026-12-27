import clsx from "clsx";
import { formatNumber } from "@/lib/format";

/** من هذه النسبة يُنتبه للحد قبل أن يوقف الإرسال */
const NEAR = 70;
export const percentOf = (used: number, limit: number): number =>
  Math.min(100, Math.max(0, Math.round((used * 100) / limit)));

/** كم أخذت الشركة من حد دينها. الرقم مكتوب بجانبه، فاللون ليس وحده */
export function LimitBar({ percent, className }: { percent: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx("block h-2.5 overflow-hidden rounded-pill bg-brand-tint", className)}
    >
      <span
        className={clsx(
          "block h-full rounded-pill",
          percent >= 100 ? "bg-bad" : percent >= NEAR ? "bg-gold" : "bg-good",
        )}
        style={{ width: `${percent}%` }}
      />
    </span>
  );
}

export const LimitCell = ({ used, limit }: { used: number; limit: number }) => {
  const percent = percentOf(used, limit);
  return (
    <span className="flex items-center gap-3">
      <b className="w-12 tabular-nums">{formatNumber(percent)}%</b>
      <LimitBar percent={percent} className="w-20" />
    </span>
  );
};
