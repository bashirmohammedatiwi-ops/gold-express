import { useSyncExternalStore } from "react";

const KEY = "start-advice-hidden";
const CHANGED = "start-advice-changed";
/** متصفح يمنع الحفظ: يبقى الاختيار حتى تُغلق الصفحة */
let temporary: string | undefined;

function read(): string {
  if (temporary !== undefined) return temporary;
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(notify: () => void): () => void {
  window.addEventListener("storage", notify);
  window.addEventListener(CHANGED, notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener(CHANGED, notify);
  };
}

/** أخفى المدير نصائح بداية فرعه. اختيار عرض على هذا الجهاز، فلا يُكتب في بيانات الفرع */
export function useHiddenAdvice(branchId: number) {
  const hidden = useSyncExternalStore(subscribe, read, () => "")
    .split(",")
    .filter(Boolean);
  const mine = String(branchId);
  const isHidden = hidden.includes(mine);
  const toggle = () => {
    const next = (isHidden ? hidden.filter((id) => id !== mine) : [...hidden, mine]).join(",");
    try {
      localStorage.setItem(KEY, next);
      temporary = undefined;
    } catch {
      temporary = next;
    }
    window.dispatchEvent(new Event(CHANGED));
  };
  return [isHidden, toggle] as const;
}
