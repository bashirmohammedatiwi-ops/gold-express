import { type FormEvent, useEffect, useState } from "react";

/** ما كُتب في الشاشة ولم يُحفظ. يسأل عنه components/unsaved-guard قبل المغادرة */
const written = new Set<symbol>();

export const hasUnsaved = (): boolean => written.size > 0;
export const forgetUnsaved = (): void => written.clear();

/** لنموذج يطول: mark مع onInput، وclear بعد الحفظ إذا بقي النموذج أمام صاحبه */
export function useUnsaved() {
  const [key] = useState(() => Symbol("form"));
  useEffect(() => () => void written.delete(key), [key]);
  return {
    mark: ({ target, currentTarget }: FormEvent) => {
      // نافذة فُتحت من داخل النموذج لها حسابها
      if (!currentTarget.contains(target as Node)) return;
      // البحث داخل النموذج ليس كتابة تضيع
      if (target instanceof HTMLInputElement && target.type === "search") return;
      written.add(key);
    },
    clear: () => void written.delete(key),
    isMarked: () => written.has(key),
  };
}
