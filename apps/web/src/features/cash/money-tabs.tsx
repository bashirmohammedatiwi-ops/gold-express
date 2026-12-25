"use client";

import { usePathname } from "next/navigation";
import { SectionTabs } from "@/components/section-tabs";
import { moneyTabsAt } from "@/lib/nav";
import { useMe } from "@/lib/queries";

export const MoneyTabs = () => (
  <SectionTabs label="شاشات المال" tabs={moneyTabsAt(useMe(), usePathname())} />
);
