"use client";

import clsx from "clsx";
import Link from "next/link";
import { Fragment } from "react";
import { partsOf } from "@/lib/nav-tabs";
import { useOpenSection, useSections } from "@/lib/use-sections";
import { SectionStrip } from "./section-strip";

/** شاشات القسم المفتوح، على الهاتف وحين تُطوى القائمة. في القائمة المفتوحة مكانها تحت قسمها */
export function SectionTabs() {
  const { pathname, section } = useOpenSection(useSections());
  const screens = section?.isLong ? [] : (section?.screens ?? []);
  // تفاصيل سطر واحد فيها رجوع، لا شريط
  if (screens.length < 2 || !screens.some(({ href }) => href === pathname)) return null;
  return (
    <SectionStrip
      active={pathname}
      label={`شاشات ${section?.label}`}
      className="-mx-1.5 rounded-control bg-black/10 lg:hidden lg:folded:flex"
    >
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
                  prefetch={false}
                  href={href}
                  aria-current={isOpen ? "page" : undefined}
                  className={clsx(
                    "flex h-11 items-center rounded-control px-3.5 font-semibold whitespace-nowrap",
                    isOpen
                      ? "bg-gold text-on-gold"
                      : "text-on-brand-muted hover:bg-white/15 hover:text-white",
                  )}
                >
                  {label}
                </Link>
              </li>
            );
          })}
        </Fragment>
      ))}
    </SectionStrip>
  );
}
