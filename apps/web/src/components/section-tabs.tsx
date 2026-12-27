"use client";

import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { tabsOf } from "@/lib/nav";
import type { Tab } from "@/lib/nav-tabs";
import { modulesQuery, useMe } from "@/lib/queries";
import { Menu, MenuLink } from "./ui";

/** ما يتسع له الرأس. الأكثر استعمالاً أولاً، والبقية في «المزيد» */
const SHOWN = 6;
const TAB =
  "flex h-11 items-center gap-1.5 rounded-control border px-3.5 font-semibold whitespace-nowrap";
const ON = "border-white bg-white text-[#1f2e9e]";
const OFF = "border-white/30 hover:bg-white/10";

/** على الهاتف قد تكون الشاشة المفتوحة آخر الشريط، فيُسحب إليها */
const showInStrip = (link: HTMLAnchorElement | null) =>
  link?.scrollIntoView({ block: "nearest", inline: "center" });

/** تنقل بين شاشات القسم الواحد، داخل الرأس الأزرق */
export function SectionTabs({ label, tabs }: { label: string; tabs: readonly Tab[] }) {
  const pathname = usePathname();
  const modules = useQuery(modulesQuery).data ?? [];
  const isOn = ({ module }: Tab) =>
    !module || modules.some(({ name, isOn: works }) => name === module && works);
  const shown = tabsOf(useMe(), tabs).filter(isOn);
  if (shown.length < 2) return null;
  // «المزيد» لشاشة واحدة لا يوفر مكاناً
  const fits = shown.length > SHOWN + 1 ? SHOWN : shown.length;
  const rest = shown.slice(fits);
  const opened = rest.find(({ href }) => href === pathname);
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 lg:-mx-7 lg:px-7">
      <ul className="flex gap-2">
        {shown.slice(0, fits).map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                ref={active ? showInStrip : undefined}
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(TAB, active ? ON : OFF)}
              >
                {label}
              </Link>
            </li>
          );
        })}
        {rest.length > 0 && (
          <li>
            <Menu label={opened?.label ?? "المزيد"} className={clsx(TAB, opened ? ON : OFF)}>
              {rest.map(({ href, label }) => (
                <MenuLink key={href}>
                  <Link href={href} aria-current={href === pathname ? "page" : undefined}>
                    {label}
                  </Link>
                </MenuLink>
              ))}
            </Menu>
          </li>
        )}
      </ul>
    </nav>
  );
}
