"use client";

import { usePathname } from "next/navigation";
import { helpAt } from "@/features/help/screens";
import { SHORTCUTS } from "@/lib/shortcuts";
import { ScreenTools } from "./screen-tools";

/** شرح شاشات الموظفين من features/help/screens.ts */
export const PageTools = () => <ScreenTools help={helpAt(usePathname())} shortcuts={SHORTCUTS} />;
