"use client";

import clsx from "clsx";
import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { useOpenSection, useSections } from "@/lib/use-sections";

/** ما يتسع له أسفل الهاتف، وبعده «المزيد» */
const SHOWN = 4;

/** تنقل الهاتف: الأقسام الأولى تحت الإبهام، والبقية بشاشاتها والحساب في صفحة «المزيد» */
export function PhoneTabs() {
  const sections = useSections();
  const { section: open } = useOpenSection(sections);
  const shown = sections.slice(0, SHOWN);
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
        </PhoneTab>
      ))}
      <PhoneTab href="/menu" icon={LayoutGrid} isOpen={!open || !shown.includes(open)}>
        المزيد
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
