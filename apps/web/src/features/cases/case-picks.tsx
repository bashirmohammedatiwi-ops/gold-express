import { CASE_KIND_LABELS, type Case } from "@dahab/shared";
import { Clock } from "lucide-react";
import { useEffect, useReducer } from "react";
import { Pick, Picks } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { isLate, stateOf, toneOf } from "./case-state";

/** نبقي مؤقت المهل في القائمة وحدها حتى لا نعيد رسم نموذج التحقيق أثناء الكتابة. */
export function CasePicks({
  cases,
  chosen,
  hrefOf,
}: {
  cases: Case[];
  chosen: number | undefined;
  hrefOf: (id: number) => string;
}) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const timed = cases.some((item) => item.dueAt && item.stage !== "waiting");
  useEffect(() => {
    if (!timed) return;
    const timer = window.setInterval(tick, 30000);
    return () => window.clearInterval(timer);
  }, [timed]);
  return (
    <Picks label="القضايا">
      {cases.map((item) => {
        const late = isLate(item);
        const active = chosen === item.id;
        const owner = item.isMine
          ? "عندك"
          : item.ownerName
            ? `عند ${item.ownerName}`
            : "بلا مسؤول محدد";
        return (
          <Pick
            key={item.id}
            chosen={active}
            tone={toneOf(item)}
            href={hrefOf(item.id)}
            title={
              <span className="flex flex-wrap items-baseline justify-between gap-x-2 wrap-anywhere">
                {CASE_KIND_LABELS[item.kind]}
                <span className="text-xs tabular-nums">
                  <span className="sr-only">القضية </span>
                  <bdi dir="ltr">#{item.id}</bdi>
                </span>
              </span>
            }
            detail={
              <span className="mt-1 grid gap-1 wrap-anywhere">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {item.number && (
                    <bdi dir="ltr" className="font-semibold tabular-nums">
                      {item.number}
                    </bdi>
                  )}
                  <span>
                    {[item.branchName ?? "الإدارة العامة", !item.closedAt && owner]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex flex-wrap items-center justify-between gap-x-2">
                  <span
                    className={`inline-flex items-center gap-1 text-sm font-semibold ${late ? "text-bad over-blue:text-gold" : "text-ink over-blue:text-white"}`}
                  >
                    {item.dueAt && item.stage !== "waiting" && (
                      <Clock aria-hidden className="size-3.5 shrink-0" />
                    )}
                    {stateOf(item)}
                  </span>
                  {item.dueAt && item.stage !== "waiting" && (
                    <time dateTime={item.dueAt}>{formatMoment(item.dueAt)}</time>
                  )}
                </span>
              </span>
            }
          />
        );
      })}
    </Picks>
  );
}
