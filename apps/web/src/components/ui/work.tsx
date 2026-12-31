"use client";

import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Dot, type DotTone } from "./rows";
import { StickyBar } from "./sticky-bar";

/** شاشة عمل: قائمة ما ينتظر، وبجانبها العمل المفتوح منها */
export function WorkColumns({
  list,
  current,
  children,
}: {
  list: ReactNode;
  /** اسم المفتوح. على الهاتف تُطوى القائمة إليه، فيبدأ العمل من أعلى الشاشة */
  current?: string | undefined;
  children: ReactNode;
}) {
  // اختيار غيره يطويها وحده
  const [openAt, setOpenAt] = useState<string>();
  const isOpen = current === undefined || openAt === current;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div className="min-w-0">
        {current !== undefined && (
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={() => setOpenAt(isOpen ? undefined : current)}
            className="card flex min-h-13 w-full items-center justify-between gap-3 px-4 text-start lg:hidden"
          >
            <b>{current}</b>
            <span className="shrink-0 font-semibold text-link">{isOpen ? "أغلق" : "غيّره"}</span>
          </button>
        )}
        <div className={clsx(current !== undefined && "max-lg:mt-2.5", !isOpen && "max-lg:hidden")}>
          {list}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </div>
  );
}

/** تُسحب وحدها على الشاشة العريضة ليبقى المفتوح بجانبها. وعلى الهاتف تُسحب الصفحة نفسها */
export function Picks({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="flex flex-col gap-1.5 p-2.5 lg:max-h-[70dvh] lg:overflow-y-auto"
    >
      {children}
    </ul>
  );
}

const NOTE = "text-muted over-blue:text-on-brand-muted";
/** سطر يُفتح بجانب القائمة. المفتوح منها لازوردي */
export function Pick({
  tone,
  title,
  detail,
  aside,
  chosen,
  onPick,
  href,
}: {
  tone: DotTone;
  title: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  chosen: boolean;
  /** بدونه لا تفاصيل بجانب القائمة، والسطر رابط فقط */
  onPick?: (() => void) | undefined;
  /** الضغطة تفتح شاشته، ويكفي الوقوف عليه لترى تفاصيله */
  href?: string;
}) {
  const row = {
    "aria-current": chosen || undefined,
    // يأخذ مكان المفتوح الآن، فيُسأل أولاً عما كُتب فيه ولم يُحفظ
    "data-opens": true,
    className: clsx(
      "flex min-h-15 w-full items-center gap-3 rounded-control px-3.5 py-2.5 text-start",
      chosen ? "on-blue bg-hero" : "bg-sand hover:bg-brand-tint",
    ),
  };
  const content = (
    <>
      <span className={clsx(chosen && "rounded-full bg-panel p-1")}>
        <Dot tone={tone} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        {detail && <span className={clsx("block text-xs", NOTE)}>{detail}</span>}
      </span>
      {aside && <span className={clsx("shrink-0 text-xs tabular-nums", NOTE)}>{aside}</span>}
    </>
  );
  return (
    <li>
      {href ? (
        // ما يُفتح في الصفحة نفسها لا يرفعها إلى أولها
        <Link
          prefetch={false}
          {...row}
          href={href}
          scroll={!href.startsWith("?")}
          onMouseEnter={onPick}
          onFocus={onPick}
        >
          {content}
        </Link>
      ) : (
        <button {...row} type="button" onClick={onPick}>
          {content}
        </button>
      )}
    </li>
  );
}

/**
 * بطاقة العمل: رأسها، ثم محتواها، ثم أزرارها ثابتة أسفلها فوق شريط الهاتف. زران يكفيان، والبقية في more.
 * الأزرار لا تصعد فوق الرأس أبداً، ففيه ما يُقرأ قبل الضغط.
 */
export function WorkPanel({
  head,
  actions,
  more,
  readFirst = false,
  children,
}: {
  head?: ReactNode;
  actions?: ReactNode;
  more?: ReactNode;
  /** موافقة على مال أو قرار على شخص: الأزرار آخر البطاقة لا ثابتة، فيُقرأ كل شيء قبلها */
  readFirst?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="card min-w-0">
      {head && <div className="px-5 pt-5 sm:px-6">{head}</div>}
      <div>
        <div className="flex flex-col gap-4 p-5 sm:px-6">
          {children}
          {more && (
            <More label="أفعال أخرى">
              <div className="flex flex-wrap gap-2">{more}</div>
            </More>
          )}
        </div>
        {actions && (
          <StickyBar
            stick={!readFirst && "sticky bottom-0 max-lg:bottom-15"}
            className="flex flex-wrap gap-2.5 rounded-b-panel border-t border-line bg-panel p-4 *:min-w-32 *:flex-1 max-sm:*:flex-auto max-sm:*:px-3 *:whitespace-normal! [&>[role=alert]]:basis-full"
          >
            {actions}
          </StickyBar>
        )}
      </div>
    </section>
  );
}

export function BigAmount({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <p>
      <span className="block text-muted">{label}</span>
      <span className="figure block text-4xl leading-tight sm:text-5xl">{children}</span>
    </p>
  );
}

/** أسماء وقيم، سطر لكل واحد */
export function Lines({ items }: { items: (readonly [label: ReactNode, value: ReactNode])[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line">
      {items.map(([label, value], index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: الأسطر ثابتة الترتيب
        <div key={index} className="flex items-center justify-between gap-4 py-2.5">
          <dt className="text-muted">{label}</dt>
          <dd className="text-end font-bold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** تفاصيل لا تلزم للقرار، تُفتح عند الحاجة */
export function More({
  lazy = false,
  label,
  open,
  children,
}: {
  label: ReactNode;
  lazy?: boolean;
  /** فيها خطأ لا يُرى وهي مطوية */
  open?: boolean | undefined;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(Boolean(open));
  return (
    <details
      className="group/more"
      open={open}
      onToggle={lazy ? (e) => setExpanded(e.currentTarget.open) : undefined}
    >
      <summary className="flex min-h-11 w-fit list-none items-center gap-1.5 font-semibold text-link [&::-webkit-details-marker]:hidden">
        {label}
        <ChevronDown
          aria-hidden
          className="size-4.5 shrink-0 transition-transform group-open/more:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="flex flex-col gap-3 pt-1">{(!lazy || expanded) && children}</div>
    </details>
  );
}
