import type { FormEvent } from "react";

/** يمنع إعادة تحميل الصفحة ويرجع حقول النموذج نصوصاً */
export function formObject(event: FormEvent<HTMLFormElement>): Record<string, string> {
  event.preventDefault();
  const entries = [...new FormData(event.currentTarget)].map(([key, value]) => [
    key,
    String(value),
  ]);
  return Object.fromEntries(entries);
}

export const numberOrNull = (text: string | undefined): number | null =>
  text ? Number(text) : null;

/** بداية اليوم في بغداد. فارغ يعني الآن */
export const startOfDay = (day: string | undefined): string | null =>
  day ? `${day}T00:00:00+03:00` : null;
