"use client";

import { addDays } from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { Panel, PanelTitle } from "@/components/ui";
import { formatNumber, isoDate, namedDay } from "@/lib/format";

export interface DayColumn {
  day: string;
  value: number;
  /** ما يعدّه عمود هذا اليوم */
  href?: string | undefined;
  /** سطر ثانٍ عند المرور عليه */
  note?: string | undefined;
}

/** عدد كل يوم عموداً. أعلى يوم مكتوب رقمه، وكل يوم عند المرور عليه أو الوصول إليه بالمفاتيح */
export function DayColumns({ title, days }: { title: string; days: readonly DayColumn[] }) {
  const [shown, setShown] = useState<number>();
  const top = Math.max(1, ...days.map(({ value }) => value));
  const highest = days.findIndex(({ value }) => value === top);
  const today = isoDate();
  const isNarrow = days.length > 14;
  const step = Math.ceil(days.length / 7);
  const seen = shown === undefined ? undefined : days[shown];
  // تنزاح البطاقة مع مكان العمود، فلا تخرج من طرف الرسم
  const place = shown === undefined ? 0 : ((shown + 0.5) / days.length) * 100;
  return (
    <Panel>
      <PanelTitle
        aside={
          days.at(-1)?.day === today && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span aria-hidden className="size-2.5 rounded-sm bg-gold" />
              اليوم لم يكتمل بعد
            </span>
          )
        }
      >
        {title}
      </PanelTitle>
      <div className="relative px-4 pt-7 pb-4">
        <ol className="flex h-48 overflow-x-auto" onMouseLeave={() => setShown(undefined)}>
          {days.map(({ day, value, href }, index) => {
            const column = (
              <span className="flex h-40 w-full flex-col items-center justify-end border-b border-line px-px group-hover:bg-sand group-focus-within:bg-sand">
                {(isNarrow ? index === highest : value > 0) && (
                  <span className="mb-1 text-xs font-semibold tabular-nums">
                    {formatNumber(value)}
                  </span>
                )}
                <span
                  aria-hidden
                  className={clsx(
                    "w-full max-w-6 rounded-t-sm",
                    day === today ? "bg-gold" : "bg-brand",
                  )}
                  style={{ height: `${(value / top) * 84}%` }}
                />
              </span>
            );
            const said = `${namedDay(day)}: ${formatNumber(value)}`;
            return (
              <li
                key={day}
                className="group min-w-2 flex-1"
                onMouseEnter={() => setShown(index)}
                onFocus={() => setShown(index)}
                onBlur={() => setShown(undefined)}
              >
                {href && value > 0 ? (
                  <Link href={href} aria-label={said}>
                    {column}
                  </Link>
                ) : (
                  column
                )}
                {index % step === 0 && (
                  <span className="mt-1.5 flex justify-center text-xs text-muted tabular-nums">
                    <bdi dir="ltr">
                      {Number(day.slice(8))}/{Number(day.slice(5, 7))}
                    </bdi>
                  </span>
                )}
              </li>
            );
          })}
        </ol>
        {seen && (
          <p
            aria-hidden
            className="pointer-events-none absolute top-1 z-10 rounded-control bg-ink px-3 py-1.5 text-xs whitespace-nowrap text-page"
            style={{ insetInlineStart: `${place}%`, transform: `translateX(${place}%)` }}
          >
            {namedDay(seen.day)}: <b>{formatNumber(seen.value)}</b>
            {seen.note && <span className="block">{seen.note}</span>}
          </p>
        )}
      </div>
    </Panel>
  );
}

/** الأيام نفسها صغيرة في صف جدول: أين اشتغل وأين توقف. أعلى يوم في الصف يملأ الارتفاع */
export function DayBars({ from, values }: { from: string; values: readonly number[] }) {
  const top = Math.max(1, ...values);
  const said = (value: number, index: number) =>
    `${namedDay(addDays(from, index))}: ${formatNumber(value)}`;
  return (
    <span
      role="img"
      aria-label={values.map(said).join("، ")}
      className="inline-flex h-8 items-end gap-px border-b border-line"
    >
      {values.map((value, index) => (
        <span key={said(value, index)} title={said(value, index)} className="flex h-full items-end">
          <span
            className="w-1.5 rounded-t-[1px] bg-brand"
            style={{ height: `${(value / top) * 100}%` }}
          />
        </span>
      ))}
    </span>
  );
}
