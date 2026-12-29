import type { StoreWorkItem } from "@dahab/shared";
import clsx from "clsx";
import { ArrowDownToLine, ArrowUpFromLine, ChevronLeft, ClockAlert } from "lucide-react";
import { Dot, Panel, PanelTitle } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { detailOf, dotOf, titleOf } from "./work-items";

/** أعمال جهة واحدة، والضغط على سطر يفتحه. بلا onOpen تُقرأ فقط */
export function StoreColumn({
  direction,
  items,
  onOpen,
  isBusy,
}: {
  direction: "incoming" | "outgoing";
  items: StoreWorkItem[];
  onOpen: ((item: StoreWorkItem) => void) | undefined;
  isBusy: boolean;
}) {
  const incoming = direction === "incoming";
  const Icon = incoming ? ArrowDownToLine : ArrowUpFromLine;
  return (
    <Panel className="only:col-span-full">
      <PanelTitle
        aside={
          <span className="rounded-pill bg-sand px-2.5 py-1 font-bold tabular-nums text-muted">
            {formatNumber(items.length)}
          </span>
        }
      >
        <Icon aria-hidden className={clsx("size-5", incoming ? "text-good" : "text-link")} />
        {incoming ? "الوارد" : "الخارج"}
      </PanelTitle>
      <ul className="divide-y divide-line px-2 pb-2">
        {items.map((item) => (
          <li
            key={`${item.kind}-${item.subjectId === null ? `branch-${item.toBranchId}` : `subject-${item.subjectId}`}`}
          >
            <button
              type="button"
              disabled={!onOpen || isBusy}
              onClick={() => onOpen?.(item)}
              className={clsx(
                "group flex min-h-16 w-full items-center gap-3 rounded-field px-3 py-2.5 text-start transition-colors focus-visible:-outline-offset-2",
                onOpen && "hover:bg-sand hover:text-link",
              )}
            >
              {item.isLate ? (
                <ClockAlert aria-hidden className="size-4 shrink-0 text-bad" />
              ) : (
                <Dot tone={dotOf(item)} />
              )}
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-semibold">{titleOf(item)}</span>
                <span
                  className={clsx(
                    "block text-xs tabular-nums",
                    item.isLate ? "text-bad" : "text-muted",
                  )}
                >
                  {detailOf(item)}
                </span>
                {item.done > 0 && <ScanProgress item={item} />}
              </span>
              {onOpen && (
                <ChevronLeft
                  aria-hidden
                  className="size-4.5 shrink-0 text-muted group-hover:text-link"
                />
              )}
            </button>
          </li>
        ))}
      </ul>
      {items.length === 0 && <p className="px-5 pb-5 text-muted">لا شيء آخر ينتظر المسح هنا.</p>}
    </Panel>
  );
}

function ScanProgress({ item: { done, waiting } }: { item: StoreWorkItem }) {
  return (
    <span className="mt-1.5 flex items-center gap-3">
      <span aria-hidden className="block h-1.5 flex-1 overflow-hidden rounded-full bg-step-line">
        <span
          className={clsx("block h-full rounded-full", waiting ? "bg-brand" : "bg-good")}
          style={{ width: `${(100 * done) / (done + waiting)}%` }}
        />
      </span>
      {waiting > 0 && (
        <span className="text-xs font-semibold tabular-nums text-link">
          بقي {formatNumber(waiting)}
        </span>
      )}
    </span>
  );
}
