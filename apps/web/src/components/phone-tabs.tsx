"use client";

import clsx from "clsx";
import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { formatNumber } from "@/lib/format";
import { useMenuCounts } from "@/lib/menu-counts";
import { useOpenSection, useSections } from "@/lib/use-sections";

/** ما يتسع له أسفل الهاتف، وبعده «المزيد» */
const SHOWN = 4;

/** تنقل الهاتف: الأقسام الأولى تحت الإبهام، والبقية بشاشاتها والحساب في صفحة «المزيد» */
export function PhoneTabs() {
  const sections = useSections();
  const { section: open } = useOpenSection(sections);
  const shown = sections.filter(({ isTyped }) => !isTyped).slice(0, SHOWN);
  const counts = useMenuCounts();
  // ما ينتظره في قسم لا يظهر هنا يُعدّ على «المزيد»
  const inMore = sections
    .filter((section) => !shown.includes(section))
    .reduce((sum, { href }) => sum + (counts[href] ?? 0), 0);
  return (
    <nav
      aria-label="الأقسام"
      className="sticky bottom-0 z-30 flex border-t border-line bg-panel print:hidden lg:hidden"
    >
      {shown.map((section) => (
        <PhoneTab
          key={section.href}
          href={section.href}
          icon={section.icon}
          isOpen={section === open}
        >
          {section.short ?? section.label}
          <TabCount count={counts[section.href]} />
        </PhoneTab>
      ))}
      <PhoneTab href="/menu" icon={LayoutGrid} isOpen={!open || !shown.includes(open)}>
        المزيد
        <TabCount count={inMore} />
      </PhoneTab>
    </nav>
  );
}

export const PhoneTab = ({
  icon: Icon,
  isOpen,
  children,
  ...link
}: ComponentProps<typeof Link> & { icon: typeof LayoutGrid; isOpen: boolean }) => (
  <Link
    prefetch={false}
    {...link}
    aria-current={isOpen ? "page" : undefined}
    className={clsx(
      "relative flex min-h-15 flex-1 flex-col items-center justify-center gap-1 px-1 text-xs",
      isOpen ? "font-bold text-link" : "text-muted",
    )}
  >
    <Icon aria-hidden className="size-5" />
    {children}
  </Link>
);

/** أكثر منها لا يتسع لها طرف الشاشة */
const MOST = 99;
export const TabCount = ({ count }: { count: number | undefined }) =>
  count ? (
    <span className="absolute start-[calc(50%+0.45rem)] top-1 rounded-pill bg-gold px-1.5 text-xs font-bold text-on-gold tabular-nums">
      <span className="sr-only">ينتظرك </span>
      {count > MOST ? `+${MOST}` : formatNumber(count)}
    </span>
  ) : null;
