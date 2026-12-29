import { CASH_STOPS, type CashStop, type CashStopCode } from "@dahab/shared";
import clsx from "clsx";
import { Headline, Panel } from "@/components/ui";
import { amountText, formatNumber } from "@/lib/format";

const COLORS: Record<CashStopCode, string> = {
  couriers: "bg-gold",
  branches: "bg-brand",
  on_the_way: "bg-return",
  company: "bg-good",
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

/** خط النقد من يد المندوب إلى الإدارة: حصة كل محطة بطولها في الشريط، ورقمها تحته. ما أُخفي لا شريط له */
export function CashLine({ stops }: { stops: readonly CashStop[] }) {
  const isWhole = stops.every(({ amount }) => amount !== null);
  return (
    <Panel className="p-5">
      {isWhole && (
        <div aria-hidden className="mb-4 flex h-3 gap-0.5 max-sm:mb-2">
          {stops.map(({ code, amount }) => (
            <span
              key={code}
              className={clsx("rounded-sm", COLORS[code])}
              style={{ flexGrow: amount ?? 0 }}
            />
          ))}
        </div>
      )}
      <ol className="flex justify-between gap-5 max-sm:flex-col max-sm:gap-0 max-sm:divide-y max-sm:divide-line">
        {stops.map(({ code, amount }) => (
          <li
            key={code}
            className="flex min-w-0 flex-1 max-sm:items-center max-sm:justify-between max-sm:py-2.5 sm:flex-col"
          >
            <span className="flex items-center gap-2 text-muted">
              <span aria-hidden className={clsx("size-2 shrink-0 rotate-45", COLORS[code])} />
              {CASH_STOPS[code]}
            </span>
            <span className="figure text-xl sm:text-2xl">{amountText(amount)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
