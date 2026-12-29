import {
  RETURN_LIST_LABELS,
  RETURN_LISTS,
  type ReturnCounts,
  type ReturnList,
} from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { formatNumber } from "@/lib/format";

/** عدد كل قائمة، والضغط عليه يفتحها */
export function ReturnTabs({
  counts,
  open,
  hrefOf,
}: {
  counts: ReturnCounts | undefined;
  open: ReturnList;
  hrefOf: (list: ReturnList) => string;
}) {
  return (
    <nav aria-label="قوائم الراجع">
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        {RETURN_LISTS.map((list) => (
          // الأولى هي الكل، فتأخذ السطر الأول وحدها على الهاتف
          <li key={list} className="max-lg:first:col-span-2">
            <Link
              href={hrefOf(list)}
              scroll={false}
              prefetch={false}
              aria-current={list === open ? "page" : undefined}
              className={clsx(
                "flex h-full flex-col justify-between gap-1 rounded-control px-3.5 py-2.5 max-lg:gap-0 max-lg:py-1.5",
                list === open ? "bg-white text-[#1f2e9e]" : "bg-white/12 hover:bg-white/20",
              )}
            >
              <span className="text-sm font-semibold">{RETURN_LIST_LABELS[list]}</span>
              <span className="figure text-2xl max-lg:text-xl">
                {counts ? formatNumber(counts[list]) : "…"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
