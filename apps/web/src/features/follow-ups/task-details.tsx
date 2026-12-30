import {
  CALL_PARTIES,
  CALL_RESULTS,
  CALLERS,
  can,
  type FollowUpTask,
  STATUS_LABELS,
} from "@dahab/shared";
import { Clock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Lines, textLink } from "@/components/ui";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";

const minutes = new Intl.NumberFormat("ar-IQ", {
  style: "unit",
  unit: "minute",
  unitDisplay: "long",
});
const seconds = new Intl.NumberFormat("ar-IQ", {
  style: "unit",
  unit: "second",
  unitDisplay: "long",
});

/** نقرأ ساعة الجهاز مجدداً بعد العودة من الاتصال، فلا يتأخر العد عند تعليق التبويب. */
export function HeldUntil({ until }: { until: string }) {
  const end = Date.parse(until);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const left = Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 1000)) : 0;
  const m = Math.floor(left / 60);
  const s = left % 60;
  const spoken = [m && minutes.format(m), s && seconds.format(s)].filter(Boolean).join(" و");
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-control px-3 py-2 ${left <= 60 ? "bg-bad-wash text-bad" : "bg-brand-tint text-link"}`}
    >
      <span className="inline-flex items-center gap-2 font-bold">
        <Clock aria-hidden className="size-4" />
        <span role="timer" aria-label="الوقت المتبقي للحجز" aria-live="off">
          <bdi aria-hidden dir="ltr" className="text-lg tabular-nums">
            {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
          </bdi>
          <span className="sr-only">{spoken || "انتهى الحجز"}</span>
        </span>
      </span>
      <span className="text-sm font-semibold">
        {left ? (
          <>
            محجوزة لك حتى <time dateTime={until}>{formatMoment(until)}</time>
          </>
        ) : (
          "انتهى وقت الحجز"
        )}
      </span>
      <span aria-live="polite" className="sr-only">
        {left > 0 && left <= 60 ? "بقيت دقيقة أو أقل على انتهاء حجز المهمة" : ""}
      </span>
    </div>
  );
}

/** ما يُسأل عنه أثناء المكالمة: الشحنة، ومن اتصل قبلنا وماذا سمع */
export function TaskDetails({ task }: { task: FollowUpTask }) {
  const allowed = can(useMe(), "shipments.read");
  const number = <bdi dir="ltr">{task.number}</bdi>;
  const address = [task.areaName, task.address].filter(Boolean).join("، ");
  return (
    <>
      <div className="wrap-anywhere">
        <Lines
          items={[
            [
              "الشحنة",
              allowed ? (
                <Link
                  key="number"
                  prefetch={false}
                  href={`/shipments/${task.number}`}
                  className={textLink}
                >
                  {number}
                </Link>
              ) : (
                number
              ),
            ],
            ["حالها", STATUS_LABELS[task.status]],
            ["الفرع", task.branchName],
            ["التاجر", task.merchantName],
            ["المبلغ (د.ع)", formatNumber(task.codAmount)],
          ]}
        />
        {address && (
          <p className="mt-3">
            <span className="block text-sm text-muted">العنوان</span>
            {address}
          </p>
        )}
      </div>
      {task.calls.length > 0 ? (
        <div>
          <h3 className="font-semibold">الاتصالات السابقة · {formatNumber(task.calls.length)}</h3>
          <ol
            aria-label="الاتصالات السابقة"
            className="mt-2 grid gap-3 border-s-2 border-line ps-4"
          >
            {task.calls.toReversed().map((call) => (
              <li key={call.at} className="relative wrap-anywhere">
                <span
                  aria-hidden
                  className="absolute -start-[1.375rem] top-2 size-2.5 rounded-full bg-brand"
                />
                <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <b>{CALL_RESULTS[call.result].label}</b>
                  <time dateTime={call.at} className="text-sm text-muted">
                    {formatMoment(call.at)}
                  </time>
                </p>
                <p className="text-sm text-muted">
                  {call.isMerchants ? CALLERS.merchant[call.party] : CALL_PARTIES[call.party]} ·{" "}
                  {call.actorName}
                </p>
                {call.date && <p>{formatDate(call.date)}</p>}
                {call.note && <p>{call.note}</p>}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="text-sm text-muted">لا توجد اتصالات سابقة لهذه الشحنة.</p>
      )}
    </>
  );
}
