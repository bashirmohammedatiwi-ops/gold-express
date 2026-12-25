import { attemptSuccess } from "@dahab/shared";
import clsx from "clsx";
import { formatShare } from "@/lib/format";

/** نجاح المحاولات: شريط ومعه الرقم مكتوباً. الحدود من التصميم: 70 و80 */
export function AttemptSuccess({ period }: { period: { delivered: number; failed: number } }) {
  const share = attemptSuccess(period);
  if (share === null) return <span className="text-xs text-muted">لا محاولات بعد</span>;
  return (
    <span className="flex items-center gap-3">
      <span className="w-11 font-semibold tabular-nums">{formatShare(share)}</span>
      <span aria-hidden className="h-2 w-22 bg-sand">
        <span
          className={clsx(
            "block h-full",
            share < 0.7 ? "bg-bad" : share < 0.8 ? "bg-gold" : "bg-good",
          )}
          style={{ width: `${share * 100}%` }}
        />
      </span>
    </span>
  );
}
