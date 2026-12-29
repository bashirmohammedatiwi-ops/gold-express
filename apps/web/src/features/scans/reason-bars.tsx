import { formatShare, type ScanRefusals, scanReasonLabel } from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { formatNumber } from "@/lib/format";

/** الأسباب والأكثر أولاً. الشريط حصة السبب من كل المرفوض، والعدد بجانبه يفتح مسحاته */
export function ReasonBars({
  reasons,
  chosen,
  hrefOf,
}: {
  reasons: ScanRefusals["reasons"];
  chosen: string;
  hrefOf: (reason: string) => string;
}) {
  const total = reasons.reduce((sum, { count }) => sum + count, 0);
  return (
    <ul className="px-2.5 pb-3">
      {reasons.map(({ reason, count }) => (
        <li key={reason}>
          <Link
            prefetch={false}
            href={hrefOf(reason)}
            aria-current={reason === chosen ? "true" : undefined}
            className={clsx(
              "group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-control px-2.5 py-2.5",
              reason === chosen ? "bg-brand-tint" : "hover:bg-sand",
            )}
          >
            <span className="font-semibold group-hover:text-link">{scanReasonLabel(reason)}</span>
            <span className="tabular-nums">
              <b>{formatNumber(count)}</b>{" "}
              <span className="text-xs text-muted">{formatShare(count / total)}</span>
            </span>
            <span aria-hidden className="col-span-full h-1.5 rounded-pill bg-sand">
              <span
                className="block h-full rounded-pill bg-bad"
                style={{ width: `${(count / total) * 100}%` }}
              />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
