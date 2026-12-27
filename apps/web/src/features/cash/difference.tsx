import type { CashCount } from "@dahab/shared";
import clsx from "clsx";
import { Lines } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { oldSystemText } from "./old-system-question";

/** نتيجة العدّ بعد ظهور المطلوب: مطابق، أو مقدار النقص أو الزيادة */
export function Difference({ amount, note }: { amount: number; note?: string | undefined }) {
  const isEqual = amount === 0;
  return (
    <div
      role="status"
      className={clsx(
        "rounded-panel border px-4.5 py-3.5",
        isEqual ? "border-good bg-good-wash" : "border-bad bg-bad-wash text-bad",
      )}
    >
      {isEqual ? (
        <b className="text-lg">مطابق للمطلوب</b>
      ) : (
        <p className="flex items-center justify-between gap-4">
          <b>{amount < 0 ? "ناقص" : "زائد"}</b>
          <span className="figure text-3xl">{formatNumber(Math.abs(amount))}</span>
        </p>
      )}
      {note && <p>{note}</p>}
    </div>
  );
}

const ORDER = ["العدّ الأول", "العدّ الثاني", "العدّ الثالث", "العدّ الرابع"];

/** كل عدّ يبقى مكتوباً، فتظهر إعادة العدّ لمن يراجع */
export const CountLines = ({ counts }: { counts: readonly CashCount[] }) => (
  <Lines
    items={counts.map((count, index) => [
      [
        counts.length === 1 ? "العدّ" : (ORDER[index] ?? `العدّ ${index + 1}`),
        ...[count.countedByName, formatMoment(count.at)],
        ...[oldSystemText(count) ?? []].flat(),
      ].join("، "),
      formatNumber(count.total),
    ])}
  />
);
