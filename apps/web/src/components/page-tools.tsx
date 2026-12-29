"use client";

import { usePathname } from "next/navigation";
import { STAFF_FIRST_DAY } from "@/features/help/first-day";
import { helpAt } from "@/features/help/screens";
import { homeOf } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { SHORTCUTS } from "@/lib/shortcuts";
import { ScreenTools } from "./screen-tools";

/** شرح شاشات الموظفين من features/help/screens.ts، وفي رئيسية كل دور دليل يومه الأول */
export function PageTools() {
  const pathname = usePathname();
  const me = useMe();
  const firstDay = pathname === homeOf(me) ? STAFF_FIRST_DAY[me.role] : undefined;
  return <ScreenTools help={helpAt(pathname)} firstDay={firstDay} shortcuts={SHORTCUTS} />;
}
