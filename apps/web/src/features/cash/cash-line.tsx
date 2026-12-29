import { CASH_STOPS, type CashStop, type CashStopCode } from "@dahab/shared";
import clsx from "clsx";
import { Bike, Building2, Landmark, type LucideIcon, Truck } from "lucide-react";
import { Headline, Panel, PanelTitle } from "@/components/ui";
import { amountText, formatMoment, formatNumber, formatShare } from "@/lib/format";

const LOOKS: Record<CashStopCode, { icon: LucideIcon; bar: string }> = {
  couriers: { icon: Bike, bar: "bg-gold" },
  branches: { icon: Building2, bar: "bg-brand" },
  on_the_way: { icon: Truck, bar: "bg-return" },
  company: { icon: Landmark, bar: "bg-good" },
};

/** كل النقد في رقم واحد. المجموع يكشف ما أُخفي منه، فلا يظهر معه */
export function CashTotal({ stops }: { stops: readonly CashStop[] }) {
  if (stops.some(({ amount }) => amount === null)) {
    return <p className="text-lg font-semibold">يظهر المجموع بعد عدّ ما لم يُعدّ</p>;
  }
  return (
    <Headline
      value={formatNumber(stops.reduce((sum, { amount }) => sum + (amount ?? 0), 0))}
      label="د.ع بيد موظفينا الآن"
    />
  );
}

/** لا نسبة ولا شريط إذا كان أحد المبالغ محجوباً عن المحاسب. */
export function CashLine({ stops }: { stops: readonly CashStop[] }) {
  const total = stops.every(({ amount }) => amount !== null && amount >= 0)
    ? stops.reduce((sum, { amount }) => sum + (amount ?? 0), 0)
    : 0;
  return (
    <Panel>
      <PanelTitle>توزيع النقد (د.ع)</PanelTitle>
      {total > 0 && (
        <div aria-hidden className="mx-5 mb-4 flex h-3 overflow-hidden rounded-full">
          {stops.map(({ code, amount }) => (
            <span
              key={code}
              className={LOOKS[code].bar}
              style={{ width: `${((amount ?? 0) / total) * 100}%` }}
            />
          ))}
        </div>
      )}
      <ol className="grid grid-cols-1 divide-line px-5 pb-4 max-sm:divide-y sm:grid-cols-2 sm:gap-y-5 xl:grid-cols-4">
        {stops.map(({ code, amount, holders: [oldest] }) => {
          const { icon: Icon, bar } = LOOKS[code];
          return (
            <li
              key={code}
              className="flex min-w-0 flex-col gap-1.5 border-line max-sm:py-3 sm:px-4 sm:even:border-s sm:odd:ps-0 xl:not-first:border-s xl:nth-3:ps-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Icon aria-hidden className="size-5 text-muted" />
                <span className="font-semibold">{CASH_STOPS[code]}</span>
                {total > 0 && amount !== null && (
                  <span className="ms-auto inline-flex items-center gap-1.5 text-xs font-semibold text-muted tabular-nums">
                    <span aria-hidden className={clsx("size-2 rounded-full", bar)} />
                    {formatShare(amount / total)}
                  </span>
                )}
              </div>
              <span
                className={clsx(
                  "figure [overflow-wrap:anywhere]",
                  amount === null ? "text-sm text-muted" : "text-xl 2xl:text-2xl",
                )}
              >
                {amountText(amount)}
              </span>
              {oldest?.since && (
                <span className="text-xs text-muted">
                  الأقدم {oldest.name}، {formatMoment(oldest.since)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
