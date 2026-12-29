import { type StoreWorkItem, simplify } from "@dahab/shared";
import clsx from "clsx";
import { SearchInput } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { isIncoming, titleOf } from "./work-items";

const VIEWS = [
  { id: "all", label: "الكل", matches: () => true },
  { id: "late", label: "متأخر", matches: (item: StoreWorkItem) => item.isLate },
  {
    id: "started",
    label: "قيد المسح",
    matches: (item: StoreWorkItem) => item.done > 0 && item.waiting > 0,
  },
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
    const name = plain(titleOf(item));
    return words.every((word) => name.includes(word));
  });
}

export function WorkFilter({
  items,
  text,
  setText,
  view,
  setView,
}: {
  items: StoreWorkItem[];
  text: string;
  setText: (text: string) => void;
  view: WorkView;
  setView: (view: WorkView) => void;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
      <SearchInput label="ابحث عن فرع أو مندوب أو تاجر" value={text} onChange={setText} />
      <fieldset
        aria-label="تصفية أعمال المسح"
        className="flex min-w-0 max-w-full gap-1 overflow-x-auto rounded-control bg-sand p-1.5"
      >
        {VIEWS.map((option) => {
          const count = items.filter(option.matches).length;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={option === view}
              onClick={() => setView(option)}
              className={clsx(
                "flex min-h-11 shrink-0 items-center gap-1.5 rounded-field px-3 text-sm font-semibold transition-colors hover:text-link focus-visible:-outline-offset-3",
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
  );
}
