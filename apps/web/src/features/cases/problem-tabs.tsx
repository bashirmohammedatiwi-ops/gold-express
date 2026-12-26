"use client";

import { usePathname } from "next/navigation";
import { SectionTabs } from "@/components/section-tabs";
import { problemsAt } from "@/lib/nav";
import { useMe } from "@/lib/queries";

export const useProblems = () => problemsAt(useMe(), usePathname());

export function ProblemTabs() {
  const { title, tabs } = useProblems();
  return <SectionTabs label={`شاشات ${title}`} tabs={tabs} />;
}
