"use client";

import clsx from "clsx";
import type { ReactNode } from "react";
import { Dot, type DotTone } from "./rows";

/** شاشة عمل: قائمة ما ينتظر، وبجانبها العمل المفتوح منها */
export function WorkColumns({ list, children }: { list: ReactNode; children: ReactNode }) {
  return (
    <div className="lap grid items-start gap-5 lg:grid-cols-[18.75rem_minmax(0,1fr)]">
      {list}
      <div className="flex min-w-0 flex-col gap-5">{children}</div>
    </div>
  );
}

export function Picks({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul aria-label={label} className="flex max-h-[70dvh] flex-col gap-0.5 overflow-y-auto p-2">
      {children}
    </ul>
  );
}

/** سطر يُفتح بجانب القائمة. المفتوح منها بخلفية زرقاء خفيفة */
export function Pick({
  tone,
  title,
  detail,
  aside,
  chosen,
  onPick,
}: {
  tone: DotTone;
  title: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  chosen: boolean;
  onPick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-current={chosen || undefined}
        onClick={onPick}
        className={clsx(
          "flex min-h-13 w-full items-center gap-3 rounded-control px-3 py-2.5 text-start",
          chosen ? "bg-brand-tint" : "hover:bg-sand",
        )}
      >
        <Dot tone={tone} />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{title}</span>
          {detail && <span className="block text-xs text-muted">{detail}</span>}
        </span>
        {aside && <span className="shrink-0 text-xs text-muted tabular-nums">{aside}</span>}
      </button>
    </li>
  );
}

/** بطاقة العمل: محتواها، ثم أزرارها ثابتة أسفلها فوق شريط الهاتف */
export function WorkPanel({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="card min-w-0">
      <div className="flex flex-col gap-4 p-5 sm:px-6">{children}</div>
      {actions && (
        <div className="sticky bottom-0 flex flex-wrap gap-2.5 rounded-b-panel border-t border-line bg-panel p-4 max-lg:bottom-15 *:min-w-40 *:flex-1 *:whitespace-normal! [&>[role=alert]]:basis-full">
          {actions}
        </div>
      )}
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
export function More({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="min-h-11 content-center font-semibold text-link">{label}</summary>
      <div className="flex flex-col gap-3 pt-1">{children}</div>
    </details>
  );
}
