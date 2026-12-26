"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import { SETTINGS_TABS } from "@/lib/nav-tabs";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const filters = Object.fromEntries(useSearchParams());
  const file = SETTINGS_TABS.find(({ href }) => href === pathname)?.file;
  return (
    <Page
      title="الإعدادات"
      description="ما يسري على الشركة كلها، وسجل كل تغيير"
      header={<SectionTabs label="أقسام الإعدادات" tabs={SETTINGS_TABS} />}
      {...(file ? { download: { name: file, filters } } : {})}
    >
      {children}
    </Page>
  );
}
