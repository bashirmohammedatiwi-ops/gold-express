"use client";

import { CARRIER_USER_JOBS } from "@dahab/shared";
import { LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "@/components/brand";
import { IdentityBar } from "@/components/identity-bar";
import { PhoneTab, TabCount } from "@/components/phone-tabs";
import { FoldButton, SectionLink } from "@/components/side-menu";
import { LOGOUT, useCarrierUser } from "../queries";
import { sectionAt, sectionsFor, useWaiting } from "./nav";

/** قائمة الحاسوب */
export function CarrierMenu() {
  const me = useCarrierUser();
  const pathname = usePathname();
  const waiting = useWaiting();
  const sections = sectionsFor(me);
  const open = sectionAt(sections, pathname);
  return (
    <aside className="sticky top-0 flex h-dvh w-58 flex-col bg-side on-blue folded:w-19 max-lg:hidden">
      <div className="flex items-center justify-between gap-2 py-4 ps-5 pe-3 folded:justify-center folded:px-0">
        <Link href="/" aria-label="ذهب اكسبرس، الرئيسية" className="folded:hidden">
          <Brand onBrand />
        </Link>
        <FoldButton />
      </div>
      <nav
        aria-label="الأقسام"
        className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3 *:shrink-0"
      >
        {sections.map((section) => (
          <SectionLink
            key={section.href}
            section={section}
            isOpen={section === open}
            waiting={waiting[section.href] ?? 0}
          />
        ))}
      </nav>
      <div className="mx-3">
        <IdentityBar
          name={me.carrierName}
          detail={`${me.fullName}، ${CARRIER_USER_JOBS[me.job].label}`}
          logout={LOGOUT}
        />
      </div>
    </aside>
  );
}

/** ما يتسع له أسفل الهاتف، وبعده «المزيد» */
const SHOWN = 4;

export function CarrierTabs() {
  const pathname = usePathname();
  const waiting = useWaiting();
  const sections = sectionsFor(useCarrierUser());
  const shown = sections.slice(0, SHOWN);
  const open = sectionAt(shown, pathname);
  const behind = sections.slice(SHOWN).reduce((sum, { href }) => sum + (waiting[href] ?? 0), 0);
  return (
    <nav
      aria-label="الأقسام"
      className="sticky bottom-0 z-30 flex border-t border-line bg-panel print:hidden lg:hidden"
    >
      {shown.map(({ href, icon, label, short }) => (
        <PhoneTab key={href} href={href} icon={icon} isOpen={open?.href === href}>
          {short ?? label}
          <TabCount count={waiting[href]} />
        </PhoneTab>
      ))}
      <PhoneTab href="/more" icon={LayoutGrid} isOpen={!open}>
        المزيد
        <TabCount count={behind} />
      </PhoneTab>
    </nav>
  );
}
