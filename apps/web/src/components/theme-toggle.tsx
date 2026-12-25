"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const root = () => document.documentElement;
const subscribe = (notify: () => void) => {
  const observer = new MutationObserver(notify);
  observer.observe(root(), { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
};

/** يقرأ الوضع من الصفحة نفسها، لأن public/theme.js يضعه قبل تشغيل React */
export function ThemeToggle({ className }: { className?: string }) {
  const dark = useSyncExternalStore(
    subscribe,
    () => root().dataset.theme === "dark",
    () => false,
  );
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      aria-label={dark ? "الوضع النهاري" : "الوضع الليلي"}
      onClick={() => {
        const next = dark ? "light" : "dark";
        root().dataset.theme = next;
        localStorage.setItem("theme", next);
      }}
      className={className}
    >
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
