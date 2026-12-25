import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  type Overview,
  TODAY_PROGRESS_LABEL,
  todayProgress,
} from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { formatNumber, formatShare } from "@/lib/format";

/** أرقام الفرع في رأس لوحته. كل عدد يفتح شحناته */
export function BranchFigures({ data, branchId }: { data: Overview; branchId: number }) {
  const { now, flow } = data;
  const figures = [
    ["بانتظار الاستلام", now.fresh, "status=new"],
    ["في المخزن", now.atWarehouse, "status=at_warehouse"],
    ["في الطريق لفرع آخر", now.inTransit, "status=in_transit"],
    ["عند المندوبين", now.outForDelivery, "status=out_for_delivery"],
    ["سُلّمت اليوم", flow.delivered, "status=delivered"],
    ["متأخرة", now.late, "late=true"],
  ] as const;
  return (
    <>
      <ul className="grid grid-cols-2 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
        {figures.map(([label, value, filter]) => (
          <li key={label} className="border-white/25 px-4 first:ps-0 not-first:border-s">
            <Link href={`/shipments?${filter}&atBranchId=${branchId}`} className="block">
              <span className="text-on-brand-muted">{label}</span>
              <span
                className={clsx(
                  "figure block text-3xl",
                  filter === "late=true" && value > 0 && "text-gold",
                )}
              >
                {formatNumber(value)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="flex flex-wrap gap-x-6">
        <span>
          {TODAY_PROGRESS_LABEL} <b className="figure">{formatShare(todayProgress(flow))}</b>
        </span>
        <span>
          {ATTEMPT_SUCCESS_LABEL} <b className="figure">{formatShare(attemptSuccess(flow))}</b>
        </span>
      </p>
    </>
  );
}
