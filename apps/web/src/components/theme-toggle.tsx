"use client";

import { Moon, Sun } from "lucide-react";
import { usePageSetting } from "@/lib/page-setting";

export function ThemeToggle({ className }: { className?: string }) {
  const [isDark, toggle] = usePageSetting("theme", "dark", "light");
  const Icon = isDark ? Sun : Moon;
  return (
    <button
      type="button"
      aria-label={isDark ? "الوضع النهاري" : "الوضع الليلي"}
      onClick={toggle}
      className={className}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
