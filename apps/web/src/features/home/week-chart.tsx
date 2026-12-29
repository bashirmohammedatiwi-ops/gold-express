"use client";

import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  can,
  type Overview,
  type PlaceText,
} from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { useId, useState } from "react";
import { Panel, PanelTitle, textLink } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatDay, formatNumber, formatShare, formatWeekday } from "@/lib/format";
import { useMe } from "@/lib/queries";

/** كل عمود اختيار أصلي، فيتنقل المستخدم بالأسهم أو يلمس العمود كله. يبقى التفصيل مقروءاً بعد الاختيار. */
export function WeekChart({
  week,
  isToday,
  place,
}: {
  week: Overview["week"];
  isToday: boolean;
  place: PlaceText;
}) {
  const me = useMe();
  const group = useId();
  const [choice, choose] = useState<string>();
  const selected = week.find(({ day }) => day === choice) ?? week.at(-1);
  if (!selected) return null;
  const top = Math.max(1, ...week.map((day) => day.delivered));
  const title = `المسلّم في آخر ${week.length} أيام`;
  return (
    <Panel className="@container">
      <PanelTitle aside={isToday && <span className="text-xs text-muted">اليوم لم يكتمل بعد</span>}>
        {title}
      </PanelTitle>
      <fieldset className="relative mx-3 grid min-w-0 grid-flow-col auto-cols-fr pt-1 sm:mx-5">
        <legend className="sr-only">{title}، اختر يوماً لعرض تفاصيله</legend>
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-8 bottom-10 flex flex-col justify-between border-b border-line"
        >
          {[0, 1, 2, 3].map((level) => (
            <span key={level} className="border-t border-dashed border-line" />
          ))}
          <span />
        </span>
        {week.map((day, index) => {
          const checked = selected.day === day.day;
          const date = formatDay(new Date(day.day));
          const weekday = isToday && index === week.length - 1 ? "اليوم" : formatWeekday(day.day);
          const success = formatShare(attemptSuccess(day));
          return (
            <label key={day.day} className="group relative min-w-0 cursor-pointer">
              <input
                className="peer sr-only"
                type="radio"
                name={group}
                aria-label={`${date}، سُلّمت ${formatNumber(day.delivered)}، لم تنجح ${formatNumber(day.failed)}، ${ATTEMPT_SUCCESS_LABEL} ${success}`}
                checked={checked}
                onChange={() => choose(day.day)}
              />
              <span className="flex flex-col items-center rounded-field peer-focus-visible:outline-2 peer-focus-visible:outline-link">
                <span className="flex h-44 w-full flex-col items-center justify-end">
                  <span
                    className={clsx(
                      "mb-1.5 text-xs font-semibold tabular-nums",
                      !checked && top >= 1000 && "@max-lg:sr-only",
                      top >= 1_000_000 && "@max-2xl:sr-only",
                    )}
                  >
                    {formatNumber(day.delivered)}
                  </span>
                  <span
                    aria-hidden
                    className={clsx(
                      "w-1/2 max-w-11 rounded-t-md",
                      checked ? "bg-gold" : "bg-brand/80 group-hover:bg-brand",
                    )}
                    style={{ height: `${(day.delivered / top) * 84}%` }}
                  />
                </span>
                <span
                  className={clsx(
                    "my-1.5 flex h-7 items-center justify-center rounded-pill px-1 text-xs @lg:px-2",
                    checked ? "bg-gold-wash font-semibold text-gold-text" : "text-muted",
                  )}
                >
                  <span className="@max-lg:hidden">{weekday}</span>
                  <span className="@lg:hidden">{formatNumber(Number(day.day.slice(-2)))}</span>
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="mx-3 mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 rounded-control bg-sand px-3 py-3 sm:mx-5 sm:mb-5 @lg:px-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <time dateTime={selected.day} className="font-semibold">
            {formatDay(new Date(selected.day))}
          </time>
          {can(me, "shipments.read") && (
            <Link
              prefetch={false}
              className={textLink}
              href={`/reports/daily${queryString({ from: selected.day, to: selected.day, branchId: place.branchId, regionId: place.regionId })}`}
            >
              التقرير اليومي
            </Link>
          )}
        </div>
        <dl className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted @max-lg:w-full @lg:gap-x-6">
          {[
            ["سُلّمت", formatNumber(selected.delivered)],
            ["لم تنجح", formatNumber(selected.failed)],
            [ATTEMPT_SUCCESS_LABEL, formatShare(attemptSuccess(selected))],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="figure text-base text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  );
}
