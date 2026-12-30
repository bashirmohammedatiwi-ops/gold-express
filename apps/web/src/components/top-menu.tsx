"use client";

import clsx from "clsx";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { DropdownMenu } from "radix-ui";
import { Fragment, type ReactNode, useState } from "react";
import { formatNumber } from "@/lib/format";
import { useMenuCounts } from "@/lib/menu-counts";
import type { Section } from "@/lib/nav";
import { partsOf, type Tab } from "@/lib/nav-tabs";
import { useOpenSection, useSections } from "@/lib/use-sections";
import { AccountBar, Workplace } from "./account-bar";
import { Brand } from "./brand";
import { ScreenFinder } from "./screen-finder";
import { SectionStrip } from "./section-strip";
import { StaffFavorites } from "./staff-favorites";

export function TopMenu({ switcher }: { switcher: ReactNode }) {
  const sections = useSections();
  const { section, screen, pathname } = useOpenSection(sections);
  const counts = useMenuCounts();
  return (
    <div className="on-blue bg-side print:hidden">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2 lg:gap-4 lg:px-6">
        <Link prefetch={false} href="/" aria-label="ذهب اكسبرس، الرئيسية" className="shrink-0">
          <Brand onBrand className="max-sm:h-5! max-xl:h-6!" />
        </Link>
        <div className="min-w-0 flex-1 border-s border-white/15 ps-2 lg:max-w-56 lg:ps-4">
          <Workplace />
        </div>
        <div className="ms-auto min-w-0 max-lg:hidden lg:w-60 xl:w-80">
          <ScreenFinder
            withShortcut
            horizontal
            className="border-white/15 bg-white/6 text-on-brand-muted hover:bg-white/12"
          />
        </div>
        {switcher}
        <Link
          prefetch={false}
          href="/menu"
          aria-label="كل الأقسام"
          className="grid size-11 shrink-0 place-items-center rounded-field bg-white/10 lg:hidden"
        >
          <LayoutGrid aria-hidden className="size-5" />
        </Link>
        <div className="hidden shrink-0 border-s border-white/15 ps-3 lg:block">
          <AccountBar horizontal />
        </div>
      </div>
      <SectionStrip label="الأقسام" active={section?.href} className="mx-2 lg:mx-4">
        {sections.map((item) => (
          <TopSection
            key={`${pathname}:${item.href}`}
            section={item}
            active={section === item}
            current={section === item ? screen : undefined}
            count={counts[item.href]}
          />
        ))}
      </SectionStrip>
      <StaffFavorites horizontal />
    </div>
  );
}

function TopSection({
  section,
  active,
  current,
  count,
}: {
  section: Section;
  active: boolean;
  current: Tab | undefined;
  count: number | undefined;
}) {
  const { href, label, icon: Icon, screens } = section;
  const [expanded, setExpanded] = useState(false);
  const pathname = usePathname();
  return (
    <li
      data-active={active ? "" : undefined}
      className={clsx(
        "flex shrink-0 items-center rounded-field",
        active
          ? "relative bg-white/12 font-bold after:absolute after:inset-x-4 after:-bottom-1.5 after:h-0.75 after:rounded-t-full after:bg-gold"
          : "text-on-brand-muted hover:bg-white/6",
      )}
    >
      <Link
        prefetch={false}
        href={href}
        aria-current={pathname === href ? "page" : active ? "location" : undefined}
        onKeyDown={(event) => {
          if (
            event.key === "ArrowDown" &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey &&
            screens.length > 1
          ) {
            event.preventDefault();
            setExpanded(true);
          }
        }}
        className="flex min-h-11 items-center gap-1 rounded-field px-1 hover:bg-white/10 hover:text-white"
      >
        <Icon aria-hidden className={clsx("size-4.5", active && "text-gold")} />
        {label}
        {!!count && (
          <span className="rounded-pill bg-gold px-1.5 text-xs font-bold text-on-gold tabular-nums">
            <span className="sr-only">ينتظرك </span>
            {formatNumber(count)}
          </span>
        )}
      </Link>
      {screens.length > 1 && (
        <SectionMenu
          section={section}
          current={current}
          expanded={expanded}
          onExpand={setExpanded}
        />
      )}
    </li>
  );
}

function SectionMenu({
  section,
  current,
  expanded,
  onExpand,
}: {
  section: Section;
  current: Tab | undefined;
  expanded: boolean;
  onExpand: (open: boolean) => void;
}) {
  const pathname = usePathname();
  return (
    <DropdownMenu.Root dir="rtl" modal={false} open={expanded} onOpenChange={onExpand}>
      <DropdownMenu.Trigger
        aria-label={`شاشات ${section.label}`}
        className="grid h-11 w-7 place-items-center rounded-field hover:bg-white/15 aria-expanded:bg-white/15 aria-expanded:text-gold pointer-coarse:w-11"
      >
        <ChevronDown aria-hidden className="size-4.5" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          collisionPadding={12}
          sideOffset={8}
          className="z-40 max-h-(--radix-dropdown-menu-content-available-height) w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto card p-1.5 text-ink shadow-ticket"
        >
          {partsOf(section.screens).map(([part, screens]) => (
            <Fragment key={part}>
              {part && (
                <DropdownMenu.Label className="px-3 pt-3 pb-1 text-xs font-bold text-muted">
                  {part}
                </DropdownMenu.Label>
              )}
              {screens.map((tab) => (
                <DropdownMenu.Item key={tab.href} asChild>
                  <Link
                    prefetch={false}
                    href={tab.href}
                    aria-current={
                      pathname === tab.href ? "page" : current === tab ? "location" : undefined
                    }
                    className="flex min-h-11 items-center justify-between gap-2 rounded-field px-3 font-semibold outline-none aria-[current]:bg-brand-tint aria-[current]:text-link data-highlighted:bg-sand"
                  >
                    {tab.label}
                    {current === tab && <Check aria-hidden className="size-4.5" />}
                  </Link>
                </DropdownMenu.Item>
              ))}
            </Fragment>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
