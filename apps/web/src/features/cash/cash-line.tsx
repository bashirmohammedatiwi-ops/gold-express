import { CASH_STOPS, type CashStop, type CashStopCode } from "@dahab/shared";
import clsx from "clsx";
import { Bike, Building2, Landmark, type LucideIcon, Truck } from "lucide-react";
import { amountText, formatMoment } from "@/lib/format";

const ICONS: Record<CashStopCode, LucideIcon> = {
  couriers: Bike,
  branches: Building2,
  on_the_way: Truck,
  company: Landmark,
};

/** خط النقد في رأس الشاشة: من يد المندوب إلى الإدارة، وتحت كل محطة من يحمل الأقدم */
export function CashLine({ stops }: { stops: readonly CashStop[] }) {
  return (
    <ol className="flex gap-1.5 max-lg:flex-col">
      {stops.map(({ code, amount, holders: [oldest] }) => {
        const Icon = ICONS[code];
        return (
          <li
            key={code}
            className={clsx(
              "flex min-w-0 flex-1 gap-1 rounded-control px-4 py-3 max-lg:items-center max-lg:justify-between lg:flex-col",
              code === "couriers" ? "bg-gold text-[#12163a]" : "bg-white/15",
            )}
          >
            <span className="flex items-center gap-2 font-semibold whitespace-nowrap">
              <Icon aria-hidden className="size-4.5 shrink-0" />
              {CASH_STOPS[code]}
            </span>
            <span className="figure text-xl lg:text-3xl">{amountText(amount)}</span>
            {oldest?.since && (
              <span className="truncate text-xs max-lg:hidden">
                الأقدم {oldest.name}، {formatMoment(oldest.since)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
