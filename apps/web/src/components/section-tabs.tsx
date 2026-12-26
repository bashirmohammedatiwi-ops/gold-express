"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { tabsOf } from "@/lib/nav";
import type { Tab } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";

/** على الهاتف قد تكون الشاشة المفتوحة آخر الشريط، فيُسحب إليها */
const showInStrip = (link: HTMLAnchorElement | null) =>
  link?.scrollIntoView({ block: "nearest", inline: "center" });

/** تنقل بين شاشات القسم الواحد، داخل الرأس الأزرق */
export function SectionTabs({ label, tabs }: { label: string; tabs: readonly Tab[] }) {
  const pathname = usePathname();
  const shown = tabsOf(useMe(), tabs);
  if (shown.length < 2) return null;
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 lg:-mx-7 lg:px-7">
      <ul className="flex gap-2">
        {shown.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                ref={active ? showInStrip : undefined}
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex h-11 items-center rounded-control border px-3.5 font-semibold whitespace-nowrap",
                  active
                    ? "border-white bg-white text-[#1f2e9e]"
                    : "border-white/30 hover:bg-white/10",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
