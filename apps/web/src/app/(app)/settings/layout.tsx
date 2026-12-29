"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Page } from "@/components/page";
import { SETTINGS_TABS } from "@/lib/nav-tabs";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const filters = Object.fromEntries(useSearchParams());
  const screen = SETTINGS_TABS.find(({ href }) => href === pathname);
  return (
    <Page
      title={screen?.label ?? "الإعدادات"}
      description={screen ? undefined : "ما يسري على الشركة كلها، وسجل كل تغيير"}
      {...(screen?.file && { download: { name: screen.file, filters } })}
    >
      {children}
    </Page>
  );
}
