import { useSyncExternalStore } from "react";

const page = () => document.documentElement;

/** اختيار على هذا الجهاز وحده، تقرؤه CSS من عنصر الصفحة. public/theme.js يضعه قبل تشغيل React */
export function usePageSetting(name: "theme" | "menu", on: string, off: string) {
  const isOn = useSyncExternalStore(
    (notify) => {
      const observer = new MutationObserver(notify);
      observer.observe(page(), { attributeFilter: [`data-${name}`] });
      return () => observer.disconnect();
    },
    () => page().dataset[name] === on,
    () => false,
  );
  const toggle = () => {
    const next = isOn ? off : on;
    page().dataset[name] = next;
    try {
      localStorage.setItem(name, next);
    } catch {
      // يبقى الاختيار على الصفحة الحالية إذا منع المتصفح حفظه.
    }
  };
  return [isOn, toggle] as const;
}
