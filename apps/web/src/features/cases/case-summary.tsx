"use client";

import { type CaseDetail, ESCALATION_LEVELS, stageLabel } from "@dahab/shared";
import { CheckCircle, Clock, PauseCircle, UserRound } from "lucide-react";
import { useEffect, useReducer } from "react";
import { Badge } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { isLate, stateOf } from "./case-state";

/** مهلة التحقيق متوقفة عند انتظار طرف آخر. تاريخ الإغلاق يحلّ محلها بعد الحسم. */
export function CaseSummary({ item }: { item: CaseDetail }) {
  const { isMine, ownerName, closedAt, stage, dueAt, level } = item;
  const waiting = stage === "waiting";
  const running = !closedAt && !waiting && !!dueAt;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [running]);
  const late = running && isLate(item);
  const owner = isMine ? "عندك" : ownerName ? `عند ${ownerName}` : "بلا مسؤول محدد";
  const status = waiting && !item.waitingFor ? "" : stateOf(item);
  const Icon = closedAt ? CheckCircle : waiting ? PauseCircle : Clock;
  return (
    <>
      <section
        aria-label="حالة القضية ومسؤولها"
        className="grid gap-2 rounded-control bg-sand px-4 py-3 wrap-anywhere"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold">{stageLabel(item)}</span>
          {!closedAt && (
            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm">
              <UserRound aria-hidden className="size-4 shrink-0" />
              {isMine ? <Badge tone="brand">{owner}</Badge> : owner}
            </span>
          )}
        </div>
        {(status || waiting) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line pt-2">
            <span
              className={`inline-flex items-center gap-2 font-semibold ${late ? "text-bad" : ""}`}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              {status || "المهلة متوقفة"}
            </span>
            {running && dueAt && (
              <time className="text-sm text-muted tabular-nums" dateTime={dueAt}>
                {formatMoment(dueAt)}
              </time>
            )}
            {waiting && status && <span className="text-sm text-muted">المهلة متوقفة</span>}
          </div>
        )}
        {!closedAt && level > 0 && ESCALATION_LEVELS[level] && (
          <p className="text-sm text-muted">مستوى المتابعة · {ESCALATION_LEVELS[level]}</p>
        )}
      </section>
      <p className="text-lg leading-relaxed whitespace-pre-line wrap-anywhere sm:text-xl">
        {item.note}
      </p>
    </>
  );
}
