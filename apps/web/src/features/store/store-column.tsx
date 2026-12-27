import type { StoreWorkItem } from "@dahab/shared";
import clsx from "clsx";
import { ChevronLeft } from "lucide-react";
import { Dot, Panel, PanelTitle } from "@/components/ui";
import { detailOf, dotOf, titleOf } from "./work-items";

/** أعمال جهة واحدة، والضغط على سطر يفتحه. بلا onOpen تُقرأ فقط */
export const StoreColumn = ({
  title,
  items,
  onOpen,
  isBusy,
}: {
  title: string;
  items: StoreWorkItem[];
  onOpen: ((item: StoreWorkItem) => void) | undefined;
  isBusy: boolean;
}) => (
  <Panel>
    <PanelTitle>{title}</PanelTitle>
    <ul className="divide-y divide-line px-5 pb-2">
      {items.map((item) => (
        <li key={`${item.kind}-${item.subjectId ?? item.toBranchId}`}>
          <button
            type="button"
            disabled={!onOpen || isBusy}
            onClick={() => onOpen?.(item)}
            className={clsx(
              "flex min-h-15 w-full items-center gap-4 py-2.5 text-start",
              onOpen && "hover:text-link",
            )}
          >
            <Dot tone={dotOf(item)} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{titleOf(item)}</span>
              <span className={clsx("block text-xs", item.isLate ? "text-bad" : "text-muted")}>
                {detailOf(item)}
              </span>
            </span>
            {onOpen && <ChevronLeft aria-hidden className="size-5 text-muted" />}
          </button>
        </li>
      ))}
    </ul>
    {items.length === 0 && <p className="px-5 pb-5 text-muted">لا شيء آخر ينتظر المسح هنا.</p>}
  </Panel>
);
