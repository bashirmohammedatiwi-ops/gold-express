import { type StoreWorkItem, simplify } from "@dahab/shared";
import clsx from "clsx";
import { SearchInput } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import {
  hasWork,
  isIncoming,
  isMorning,
  needsReview,
  needsTrip,
  titleOf,
  tripOf,
} from "./work-items";

const VIEWS = [
  { id: "all", label: "الكل", matches: () => true },
  { id: "late", label: "متأخر", matches: (item: StoreWorkItem) => item.isLate },
  {
    id: "started",
    label: "قيد المسح",
    matches: (item: StoreWorkItem) => item.done > 0 && item.waiting > 0,
  },
  { id: "review", label: "اكتمل المسح", matches: needsReview },
  { id: "unplanned", label: "بلا رحلة", matches: needsTrip },
  { id: "couriers", label: "خروج المندوبين", matches: isMorning },
  { id: "incoming", label: "وارد", matches: isIncoming },
  { id: "outgoing", label: "خارج", matches: (item: StoreWorkItem) => !isIncoming(item) },
] as const;

export type WorkView = (typeof VIEWS)[number];
export const ALL_WORK = VIEWS[0];

const plain = (text: string) => simplify(text.replaceAll(/[ً-ْ]/g, "")).toLowerCase();

export function matchingWork(items: StoreWorkItem[], text: string) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((item) => {
    const trip = tripOf(item);
    const name = plain(trip ? `${titleOf(item)} رحلة ${trip}` : titleOf(item));
    return words.every((word) => name.includes(word));
  });
}

export function WorkFilter({
  all,
  items,
  text,
  setText,
  view,
  setView,
}: {
  /** قبل البحث: منه تُعرف الأزرار التي لها عمل، فلا تتبدل وهو يكتب */
  all: StoreWorkItem[];
  items: StoreWorkItem[];
  text: string;
  setText: (text: string) => void;
  view: WorkView;
  setView: (view: WorkView) => void;
}) {
  const selected = items.filter(view.matches);
  const incoming = selected.filter(isIncoming).length;
  const summary =
    view.id === "review"
      ? `بانتظار إغلاق المطابقة: ${formatNumber(incoming)} • بانتظار الانطلاق: ${formatNumber(selected.length - incoming)}`
      : view.id === "unplanned"
        ? `شحنات تنتظر فتح رحلة: ${formatNumber(selected.reduce((sum, item) => sum + item.waiting, 0))}`
        : null;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <SearchInput label="ابحث عن فرع أو مندوب أو تاجر أو رحلة" value={text} onChange={setText} />
        <fieldset
          aria-label="تصفية أعمال المسح"
          className="flex min-w-0 max-w-full flex-wrap gap-1 rounded-control bg-sand p-1.5"
        >
          {VIEWS.filter((one) => one === view || all.some(one.matches)).map((option) => {
            const count = items.filter((item) => hasWork(item) && option.matches(item)).length;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={option === view}
                onClick={() => setView(option)}
                className={clsx(
                  "flex min-h-11 grow items-center justify-center gap-1.5 rounded-field px-3 text-sm font-semibold transition-colors hover:text-link focus-visible:-outline-offset-3",
                  option === view ? "bg-panel text-link shadow-sm" : "text-muted hover:bg-panel/60",
                )}
              >
                {option.label}
                <span
                  className={clsx(
                    "text-xs tabular-nums",
                    option.id === "late" && count > 0 && "text-bad",
                  )}
                >
                  {formatNumber(count)}
                </span>
              </button>
            );
          })}
        </fieldset>
      </div>
      {summary && selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-sand px-4 py-2 text-sm">
          <p role="status" className="font-semibold tabular-nums">
            {summary}
          </p>
          <button
            type="button"
            className="min-h-10 font-semibold text-link hover:underline"
            onClick={() => setView(ALL_WORK)}
          >
            ألغِ التصفية
          </button>
        </div>
      )}
    </div>
  );
}
