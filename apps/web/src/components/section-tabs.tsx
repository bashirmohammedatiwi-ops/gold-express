"use client";

import clsx from "clsx";
import Link from "next/link";
import { Fragment } from "react";
import { partsOf } from "@/lib/nav-tabs";
import { useOpenSection, useSections } from "@/lib/use-sections";

/** قد تكون الشاشة المفتوحة آخر الشريط، فيُسحب إليها */
const showInStrip = (link: HTMLAnchorElement | null) =>
  link?.scrollIntoView({ block: "nearest", inline: "center" });

/** شاشات القسم المفتوح، على الهاتف وحين تُطوى القائمة. في القائمة المفتوحة مكانها تحت قسمها */
export function SectionTabs() {
  const { pathname, section } = useOpenSection(useSections());
  const screens = section?.isLong ? [] : (section?.screens ?? []);
  // تفاصيل سطر واحد فيها رجوع، لا شريط
  if (screens.length < 2 || !screens.some(({ href }) => href === pathname)) return null;
  return (
    <nav
      aria-label={`شاشات ${section?.label}`}
      className="-mx-4 overflow-x-auto px-4 py-1 lg:-mx-6.5 lg:hidden lg:px-6.5 lg:folded:block"
    >
      <ul className="flex gap-2">
        {partsOf(screens).map(([name, inPart]) => (
          <Fragment key={name}>
            {name && (
              <li className="self-center ps-1.5 text-xs font-bold whitespace-nowrap text-on-brand-muted">
                {name}
              </li>
            )}
            {inPart.map(({ href, label }) => {
              const isOpen = pathname === href;
              return (
                <li key={href}>
                  <Link
                    ref={isOpen ? showInStrip : undefined}
                    href={href}
                    aria-current={isOpen ? "page" : undefined}
                    className={clsx(
                      "flex h-11 items-center rounded-control px-3.5 font-semibold whitespace-nowrap",
                      isOpen ? "bg-white text-[#1f2e9e]" : "bg-white/15 hover:bg-white/25",
                    )}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}
