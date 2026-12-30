"use client";

import clsx from "clsx";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode, useEffect, useRef } from "react";
import { formatNumber } from "@/lib/format";
import { useMenuCounts } from "@/lib/menu-counts";
import type { Section } from "@/lib/nav";
import { partsOf, type Tab } from "@/lib/nav-tabs";
import { usePageSetting } from "@/lib/page-setting";
import { useOpenSection, useSections } from "@/lib/use-sections";
import { AccountBar, Workplace } from "./account-bar";
import { Brand } from "./brand";
import { ScreenFinder } from "./screen-finder";
import { navigateLinks, revealInSide } from "./section-strip";
import { StaffFavorites } from "./staff-favorites";

/** قائمة الحاسوب. تُطوى إلى أيقونات لمن يريد جدولاً أعرض. على الهاتف مكانها PhoneTabs */
export function SideMenu({ switcher }: { switcher: ReactNode }) {
  const counts = useMenuCounts();
  const sections = useSections();
  const { section: open, screen, pathname } = useOpenSection(sections);
  const menu = useRef<HTMLElement>(null);
  const selected = screen?.href ?? open?.href;
  useEffect(() => {
    const box = menu.current;
    if (!box || !pathname || !selected) return;
    const reveal = () => {
      // عند الطي تختفي روابط الشاشات فيبقى رابط القسم نفسه.
      const links = box.querySelectorAll<HTMLAnchorElement>("a[aria-current]");
      const current = Array.from(links).findLast((link) => link.getClientRects().length > 0);
      if (current) revealInSide(box, current);
    };
    const resize = new ResizeObserver(reveal);
    resize.observe(box);
    reveal();
    return () => resize.disconnect();
  }, [pathname, selected]);
  return (
    <aside className="sticky top-0 flex h-dvh w-60 flex-col xl:w-64 bg-side on-blue folded:w-19! max-lg:hidden print:hidden">
      <div className="flex items-center justify-between gap-2 py-2.5 ps-5 pe-3 folded:justify-center folded:px-0">
        <Link prefetch={false} href="/" aria-label="ذهب اكسبرس، الرئيسية" className="folded:hidden">
          <Brand onBrand className="h-6!" />
        </Link>
        <FoldButton />
      </div>
      <div className="mx-3 mb-3 grid gap-2 rounded-control border border-white/10 bg-white/5 p-2 folded:border-0 folded:bg-transparent folded:p-0">
        <div className="px-1.5 py-1 folded:hidden">
          <Workplace />
        </div>
        <ScreenFinder
          withShortcut
          className="border-white/15 bg-side/70 text-on-brand-muted hover:bg-white/10 folded:justify-center"
        />
      </div>
      <StaffFavorites />
      <nav
        ref={menu}
        aria-label="الأقسام"
        onKeyDown={(event) => navigateLinks(event, "side")}
        className="flex min-h-12 flex-1 flex-col gap-1 overflow-y-auto overscroll-y-contain px-3 pt-1 pb-3 [scrollbar-width:thin] [scrollbar-color:var(--color-control-line)_transparent]"
      >
        {sections.map((section) => (
          <div key={section.href} className="shrink-0">
            <SectionLink
              staff
              section={section}
              isOpen={section === open}
              waiting={counts[section.href] ?? 0}
            />
            {section === open && !section.isLong && section.screens.length > 1 && (
              <Screens section={section} open={screen} />
            )}
          </div>
        ))}
      </nav>
      <div className="mx-3 border-t border-white/12 pt-2.5">
        {switcher}
        <AccountBar />
      </div>
    </aside>
  );
}

export function FoldButton() {
  const [isFolded, toggle] = usePageSetting("menu", "folded", "open");
  const Icon = isFolded ? PanelRightOpen : PanelRightClose;
  const label = isFolded ? "افتح القائمة" : "اطوِ القائمة";
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggle}
      className="grid size-11 place-items-center rounded-control text-on-brand-muted hover:bg-white/10 hover:text-white"
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}

export const SectionLink = ({
  section: { href, label, icon: Icon },
  isOpen,
  staff = false,
  waiting,
}: {
  section: Pick<Section, "href" | "label" | "icon">;
  isOpen: boolean;
  staff?: boolean;
  waiting: number;
}) => (
  <Link
    prefetch={false}
    href={href}
    title={label}
    aria-current={isOpen ? "page" : undefined}
    className={clsx(
      "relative flex h-10.5 items-center gap-2.5 rounded-xl px-3 folded:justify-center",
      staff && "group/section transition-colors focus-visible:outline-gold",
      staff &&
        isOpen &&
        "before:absolute before:start-0 before:h-5 before:w-1 before:rounded-pill before:bg-gold",
      isOpen
        ? "bg-white/12 font-semibold"
        : "text-on-brand-muted hover:bg-white/8 hover:text-white",
    )}
  >
    <Icon aria-hidden className={clsx("size-5 shrink-0", staff && isOpen && "text-gold")} />
    <span className="folded:sr-only">{label}</span>
    {staff && (
      <span
        aria-hidden
        data-label={label}
        className="pointer-events-none fixed start-21 z-40 hidden rounded-control border border-white/15 bg-side px-3 py-2 text-sm font-semibold text-white shadow-ticket before:content-[attr(data-label)] folded:group-focus-visible/section:block folded:group-hover/section:block"
      />
    )}
    {waiting > 0 && (
      <span className="ms-auto rounded-pill bg-gold px-1.5 text-xs font-bold text-on-gold tabular-nums folded:absolute folded:end-0.5 folded:top-0">
        <span className="sr-only">ينتظرك </span>
        {formatNumber(waiting)}
      </span>
    )}
  </Link>
);

/** شاشات القسم المفتوح تحته، والمعيّن الذهبي عند المفتوحة منها */
const Screens = ({ section, open }: { section: Section; open: Tab | undefined }) => (
  <ul
    aria-label={`شاشات ${section.label}`}
    className="relative ms-5.5 mt-1 mb-2 before:absolute before:inset-y-1 before:-start-px before:w-px before:bg-white/15 folded:hidden"
  >
    {partsOf(section.screens).map(([name, screens]) => (
      <Fragment key={name}>
        {name && (
          <li className="ps-5 pt-3 pb-1 text-xs font-bold text-on-brand-muted first:pt-1">
            {name}
          </li>
        )}
        {screens.map((screen) => (
          <li key={screen.href}>
            <ScreenLink screen={screen} isOpen={screen === open} />
          </li>
        ))}
      </Fragment>
    ))}
  </ul>
);

const ScreenLink = ({ screen: { href, label }, isOpen }: { screen: Tab; isOpen: boolean }) => (
  <Link
    prefetch={false}
    href={href}
    aria-current={isOpen ? "page" : undefined}
    className={clsx(
      "relative flex min-h-8.5 items-center rounded-lg ps-5 pe-2",
      isOpen
        ? "bg-white/6 font-semibold text-white before:absolute before:-start-1 before:size-2 before:rotate-45 before:rounded-[2px] before:bg-gold"
        : "text-on-brand-muted hover:bg-white/8 hover:text-white",
    )}
  >
    {label}
  </Link>
);
