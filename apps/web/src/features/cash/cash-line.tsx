import { CASH_STOPS, type CashStop, type CashStopCode } from "@dahab/shared";
import clsx from "clsx";
import { Bike, Building2, Landmark, type LucideIcon, Truck } from "lucide-react";
import { Headline, IconTile, Panel, PanelTitle, type TileTone } from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";

const LOOKS: Record<CashStopCode, { icon: LucideIcon; tone: TileTone; bar: string }> = {
  couriers: { icon: Bike, tone: "warn", bar: "bg-gold" },
  branches: { icon: Building2, tone: "brand", bar: "bg-brand" },
  on_the_way: { icon: Truck, tone: "brand", bar: "bg-return" },
  company: { icon: Landmark, tone: "brand", bar: "bg-good" },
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

/** خط النقد من يد المندوب إلى الإدارة، وتحت كل محطة من يحمل الأقدم، ثم حصة كل محطة */
export function CashLine({ stops }: { stops: readonly CashStop[] }) {
  return (
    <>
      <ol className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4.5">
        {stops.map(({ code, amount, holders: [oldest] }) => (
          <li key={code} className="card flex min-w-0 flex-col gap-2 p-4 sm:p-5">
            <IconTile {...LOOKS[code]} />
            <span className="text-muted">{CASH_STOPS[code]}</span>
            <span className="figure text-xl sm:text-2xl">{amountText(amount)}</span>
            {oldest?.since && (
              <span className="text-xs text-muted">
                الأقدم {oldest.name}، {formatMoment(oldest.since)}
              </span>
            )}
          </li>
        ))}
      </ol>
      {stops.every(({ amount }) => amount !== null) && (
        <Panel>
          <PanelTitle>حصة كل مكان</PanelTitle>
          <div aria-hidden className="mx-5 flex h-2.5 gap-0.5">
            {stops.map(({ code, amount }) => (
              <span
                key={code}
                className={clsx("rounded-sm", LOOKS[code].bar)}
                style={{ flexGrow: amount ?? 0 }}
              />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 px-5 pt-3 pb-5 text-xs text-muted">
            {stops.map(({ code }) => (
              <li key={code} className="flex items-center gap-1.5">
                <span aria-hidden className={clsx("size-2 rotate-45", LOOKS[code].bar)} />
                {CASH_STOPS[code]}
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
