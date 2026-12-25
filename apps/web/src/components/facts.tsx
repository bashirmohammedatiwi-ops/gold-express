import type { ReactNode } from "react";

/** أسماء وقيم. الفارغ يُكتب صراحة حتى يُعرف أنه ناقص لا مخفي */
export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="font-semibold wrap-anywhere">
            {value ?? <span className="font-normal text-muted">غير مكتوب</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
