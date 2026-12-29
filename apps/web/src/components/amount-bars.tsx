import Link from "next/link";
import type { ReactNode } from "react";
import { formatNumber } from "@/lib/format";

/** مبالغ من نوع واحد، وتحت كل مبلغ طوله من أكبرها. كل سطر يُفتح إلى ما يعدّه */
export function AmountBars({
  items,
}: {
  items: { key: string; label: string; amount: number; href: string; note?: ReactNode }[];
}) {
  const most = Math.max(...items.map(({ amount }) => amount), 1);
  return (
    <ul className="mx-5 divide-y divide-line pb-1">
      {items.map(({ key, label, amount, href, note }) => (
        <li key={key}>
          <Link href={href} className="group grid gap-1.5 py-3">
            <span className="flex items-center justify-between gap-3">
              <span className="font-semibold group-hover:text-link">{label}</span>
              <span className="font-semibold text-link tabular-nums">{formatNumber(amount)}</span>
            </span>
            {/* السالب بلا طول، ورقمه يقوله */}
            <span aria-hidden className="h-1 rounded-pill bg-sand">
              <span
                className="block h-full rounded-pill bg-brand"
                style={{ width: `${(Math.max(amount, 0) / most) * 100}%` }}
              />
            </span>
            {note && <span className="text-xs text-muted">{note}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
