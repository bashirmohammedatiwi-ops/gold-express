"use client";

import { LayoutGrid, Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { PhoneTab } from "@/components/phone-tabs";
import { formatNumber } from "@/lib/format";
import { useMember } from "../queries";
import { mayAddOrders, NEW_ORDER, sectionAt, sectionsFor } from "./nav";
import { useWaiting } from "./waiting";

/** ما يتسع له أسفل الهاتف مع «طلب جديد» و«المزيد» */
const SHOWN = 4;

/** تنقل الهاتف. «طلب جديد» في وسطه، والبقية والحساب في «المزيد» */
export function PortalTabs() {
  const me = useMember();
  const pathname = usePathname();
  const waiting = useWaiting();
  const mayAdd = mayAddOrders(me);
  const sections = sectionsFor(me);
  const shown = sections.slice(0, mayAdd ? SHOWN - 1 : SHOWN);
  const isAdding = pathname === NEW_ORDER;
  const open = isAdding ? undefined : sectionAt(shown, pathname);
  const tabs = shown.map(({ href, icon, label, short }) => (
    <PhoneTab key={href} href={href} icon={icon} isOpen={open?.href === href}>
      {short ?? label}
      {waiting[href] ? (
        <span className="absolute start-[calc(50%+0.5rem)] top-1.5 rounded-pill bg-gold px-1.5 text-xs font-bold text-on-gold tabular-nums">
          <span className="sr-only">ينتظرك </span>
          {formatNumber(waiting[href])}
        </span>
      ) : null}
    </PhoneTab>
  ));
  if (mayAdd) {
    tabs.splice(
      2,
      0,
      <PhoneTab key={NEW_ORDER} href={NEW_ORDER} icon={Plus} isOpen={isAdding}>
        طلب جديد
      </PhoneTab>,
    );
  }
  return (
    <nav
      aria-label="الأقسام"
      className="sticky bottom-0 z-30 flex border-t border-line bg-panel print:hidden lg:hidden"
    >
      {tabs}
      <PhoneTab href="/more" icon={LayoutGrid} isOpen={!open && !isAdding}>
        المزيد
      </PhoneTab>
    </nav>
  );
}
