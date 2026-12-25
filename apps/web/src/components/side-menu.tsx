"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isInSection, sectionsOf } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { AccountBar } from "./account-bar";
import { Brand } from "./brand";

/** قائمة الحاسوب. على الهاتف مكانها PhoneTabs */
export function SideMenu() {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 flex h-dvh flex-col border-e border-white/20 bg-side on-blue max-lg:hidden">
      <Link href="/" aria-label="ذهب اكسبرس، الرئيسية" className="px-6 py-5">
        <Brand onBrand />
      </Link>
      <nav aria-label="الأقسام" className="flex flex-1 flex-col gap-1 overflow-y-auto px-3.5">
        {sectionsOf(useMe()).map((section) => {
          const { href, label, icon: Icon } = section;
          const active = isInSection(pathname, section);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "relative flex h-11.5 shrink-0 items-center gap-2.5 rounded-control px-3.5",
                active
                  ? "bg-brand-deep font-semibold ring-1 ring-white/10"
                  : "text-white/85 hover:bg-white/10 hover:text-white",
              )}
            >
              {active && (
                <span aria-hidden className="absolute -start-1 size-2 rotate-45 bg-gold" />
              )}
              <Icon aria-hidden className="size-5" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mx-3.5">
        <AccountBar />
      </div>
    </aside>
  );
}
