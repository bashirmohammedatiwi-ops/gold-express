"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { staffFirstDay } from "@/features/help/first-day";
import { summaryAt } from "@/features/help/summary";
import { homeOf } from "@/lib/nav";
import { meQuery, useMe } from "@/lib/queries";
import { useScreens } from "@/lib/screens";
import { SHORTCUTS } from "@/lib/shortcuts";
import { ScreenTools } from "./screen-tools";

/** شرح شاشات الموظفين من features/help/summary.ts، وفي رئيسية كل دور دليل يومه الأول */
export function PageTools() {
  const pathname = usePathname();
  const me = useMe();
  if (pathname !== homeOf(me))
    return <ScreenTools help={summaryAt(pathname)} shortcuts={SHORTCUTS} />;
  return <HomeTools pathname={pathname} />;
}

function HomeTools({ pathname }: { pathname: string }) {
  const me = useMe();
  const covering = !!useQuery(meQuery).data?.cover;
  const screens = useScreens();
  const firstDay = useMemo(() => {
    const targets = new Map(screens.map(({ href, label }) => [href, label]));
    return staffFirstDay(me, new Set(targets.keys()), covering).map((step) => ({
      ...step,
      destination: step.href ? targets.get(step.href) : undefined,
    }));
  }, [me, screens, covering]);
  return <ScreenTools help={summaryAt(pathname)} firstDay={firstDay} shortcuts={SHORTCUTS} />;
}
