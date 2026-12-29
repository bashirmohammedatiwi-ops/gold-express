import type { StoreWorkItem } from "@dahab/shared";
import clsx from "clsx";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClockAlert,
} from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button, Dot, Panel, PanelTitle } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { detailOf, dotOf, titleOf } from "./work-items";

const BATCH = 12;

/** استلام التجار عمل دائم يأتي بعد الرحلات في البيانات، فلا ندفنه خلف زر المزيد. */
function visibleWork(items: StoreWorkItem[], limit: number, incoming: boolean) {
  if (items.length <= BATCH) return items;
  const intakeIndex = incoming ? items.findIndex((item) => item.kind === "receive") : -1;
  const intake = items[intakeIndex];
  if (!intake || intakeIndex < BATCH) return items.slice(0, limit);
  const visible = items.slice(0, limit);
  // نحرر موضعاً واحداً في الدفعة الأولى دون تكرار الاستلام في الدفعات التالية.
  visible.splice(Math.min(intakeIndex, visible.length - 1), 1);
  visible.splice(BATCH - 1, 0, intake);
  return visible;
}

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
  const label = incoming ? "الوارد" : "الخارج";
  const [limit, setLimit] = useState(BATCH);
  const shown = visibleWork(items, limit, incoming);
  const remaining = items.length - shown.length;
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const moveFocus = useRef(false);
  // بعد ضغطة المزيد ينتقل التركيز إلى أول عمل جديد، لا إلى نهاية المجموعة التالية.
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    const row = list.current?.children.item(limit - BATCH);
    moveFocus.current = false;
    if (row instanceof HTMLElement)
      (row.querySelector<HTMLButtonElement>("button:enabled") ?? row).focus();
  }, [limit]);
  const Icon = incoming ? ArrowDownToLine : ArrowUpFromLine;
  return (
    <Panel className="only:col-span-full">
      <PanelTitle
        aside={
          <span className="rounded-pill bg-sand px-2.5 py-1 font-bold tabular-nums text-muted">
            {items.length > BATCH
              ? `${formatNumber(shown.length)} من ${formatNumber(items.length)}`
              : formatNumber(items.length)}
          </span>
        }
      >
        <Icon aria-hidden className={clsx("size-5", incoming ? "text-good" : "text-link")} />
        {label}
      </PanelTitle>
      <ul
        ref={list}
        id={listId}
        aria-label={`أعمال ${label}`}
        className="divide-y divide-line px-2 pb-2"
      >
        {shown.map((item) => (
          <li
            tabIndex={-1}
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
      {items.length > BATCH && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
          {remaining > 0 && (
            <Button
              variant="secondary"
              className="grow"
              aria-controls={listId}
              aria-label={`عرض المزيد من ${label}، بقي ${formatNumber(remaining)}`}
              onClick={() => {
                moveFocus.current = true;
                setLimit(limit + BATCH);
              }}
            >
              <ChevronDown aria-hidden className="size-4" />
              عرض المزيد · بقي {formatNumber(remaining)}
            </Button>
          )}
          {limit > BATCH && (
            <Button
              variant="quiet"
              aria-controls={listId}
              aria-label={`طيّ أعمال ${label}`}
              onClick={() => {
                moveFocus.current = true;
                setLimit(BATCH);
              }}
            >
              <ChevronUp aria-hidden className="size-4" />
              طيّ القائمة
            </Button>
          )}
        </div>
      )}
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
