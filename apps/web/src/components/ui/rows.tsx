import clsx from "clsx";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

const DOTS = {
  good: "bg-good",
  warn: "bg-gold",
  bad: "bg-bad",
  return: "bg-return",
  brand: "bg-link",
  /** لم يبدأ */
  none: "border border-step-line",
};
export type DotTone = keyof typeof DOTS;

/** معيّن الحالة الصغير. بجانبه دائماً نص يقول الحالة نفسها */
export function Dot({ tone }: { tone: DotTone }) {
  return (
    <span aria-hidden className={clsx("mx-0.5 block size-2 shrink-0 rotate-45", DOTS[tone])} />
  );
}

const TILES = {
  bad: "bg-bad-wash text-bad",
  warn: "bg-gold-wash text-gold-text",
  brand: "bg-brand-tint text-link",
};
export type TileTone = keyof typeof TILES;

export function IconTile({ icon: Icon, tone }: { icon: LucideIcon; tone: TileTone }) {
  return (
    <span className={clsx("grid size-11.5 shrink-0 place-items-center diamond", TILES[tone])}>
      <Icon aria-hidden className="size-5" />
    </span>
  );
}

export function Rows({ children }: { children: ReactNode }) {
  return <ul className="mx-5 divide-y divide-line pb-2">{children}</ul>;
}

/** سطر في بطاقة: علامته، ثم ما هو، ثم فعله. مع href يُفتح السطر كله */
export function Row({
  mark,
  title,
  detail,
  aside,
  asideBelow = false,
  href,
}: {
  mark?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  aside?: ReactNode;
  /** أزرار طويلة: تنزل تحت النص إذا ضاق المكان، فلا تضيّقه */
  asideBelow?: boolean;
  href?: string | undefined;
}) {
  const content = (
    <>
      {mark}
      <span className={clsx("min-w-0 flex-1", asideBelow && "sm:basis-56")}>
        <span className="block font-semibold group-hover:text-link">{title}</span>
        {detail && <span className="block text-xs text-muted">{detail}</span>}
      </span>
      {asideBelow ? <span className="grid max-sm:basis-full">{aside}</span> : aside}
      {href && <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted" />}
    </>
  );
  const layout = clsx("flex min-h-17 items-center gap-3.5 py-3", asideBelow && "flex-wrap");
  return (
    <li>
      {href ? (
        <Link prefetch={false} href={href} className={clsx("group", layout)}>
          {content}
        </Link>
      ) : (
        <div className={layout}>{content}</div>
      )}
    </li>
  );
}
