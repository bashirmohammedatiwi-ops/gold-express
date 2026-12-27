"use client";

import { SectionTabs } from "@/components/section-tabs";
import { BRANCH_TABS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";

/** شاشات قسم الفروع. لمن يعمل في فرع واحد لا قسم اسمه الفروع */
export const BranchTabs = () =>
  useMe().scope === "branch" ? null : <SectionTabs label="شاشات الفروع" tabs={BRANCH_TABS} />;
