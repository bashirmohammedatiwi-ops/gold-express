"use client";

import { can } from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Page } from "@/components/ui";
import { SETTINGS_TABS } from "@/lib/nav";
import { useMe } from "@/lib/queries";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const me = useMe();
  const pathname = usePathname();
  return (
    <Page title="الإعدادات" description="ما يسري على الشركة كلها، وسجل كل تغيير">
      <nav aria-label="أقسام الإعدادات" className="flex flex-wrap gap-2.5">
        {SETTINGS_TABS.filter((tab) => can(me, tab.needs)).map(({ href, label }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "flex h-11 items-center rounded-control border px-3.5 font-semibold",
                active
                  ? "border-brand bg-brand-tint text-link"
                  : "border-control-line hover:bg-sand",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      {children}
    </Page>
  );
}
