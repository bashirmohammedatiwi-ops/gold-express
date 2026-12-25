import { ATTEMPT_SUCCESS_LABEL, attemptSuccess, type Overview } from "@dahab/shared";
import clsx from "clsx";
import { Panel, PanelTitle } from "@/components/ui";
import { formatNumber, formatShare, formatWeekday } from "@/lib/format";

/** عدد المسلّم كل يوم. الرقم مكتوب فوق كل عمود، والتفاصيل عند المرور عليه */
export function WeekChart({ week, isToday }: { week: Overview["week"]; isToday: boolean }) {
  const top = Math.max(1, ...week.map((day) => day.delivered));
  return (
    <Panel>
      <PanelTitle aside={isToday && <span className="text-xs text-muted">اليوم لم يكتمل بعد</span>}>
        المسلّم في آخر {week.length} أيام
      </PanelTitle>
      <ol className="flex px-3 pt-6 pb-4">
        {week.map((day, index) => {
          const running = isToday && index === week.length - 1;
          return (
            <li key={day.day} className="group relative flex min-w-0 flex-1 flex-col items-center">
              <span className="flex h-52 w-full flex-col items-center justify-end border-b border-line">
                <span className="mb-1.5 text-xs font-semibold tabular-nums">
                  {formatNumber(day.delivered)}
                </span>
                <span
                  aria-hidden
                  className={clsx("w-6 rounded-t-sm", running ? "bg-gold" : "bg-brand")}
                  style={{ height: `${(day.delivered / top) * 82}%` }}
                />
              </span>
              <span className={clsx("mt-2 text-xs", running ? "font-semibold" : "text-muted")}>
                {running ? "اليوم" : formatWeekday(day.day)}
              </span>
              <span className="pointer-events-none absolute -top-3 z-10 hidden rounded-control bg-ink px-3 py-1.5 text-xs whitespace-nowrap text-page group-hover:block">
                لم تنجح {formatNumber(day.failed)}، {ATTEMPT_SUCCESS_LABEL}{" "}
                {formatShare(attemptSuccess(day))}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
