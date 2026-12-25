import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  type DayFlow,
  type Overview,
  type Status,
  TODAY_PROGRESS_LABEL,
  todayProgress,
} from "@dahab/shared";
import clsx from "clsx";
import { Bike, HandHelping, type LucideIcon, PackagePlus, Truck, Warehouse } from "lucide-react";
import Link from "next/link";
import { formatNumber, formatShare } from "@/lib/format";

export type HomeFilters = Record<"regionId" | "branchId" | "day", string>;

const STAGES: { key: keyof Overview["now"]; status: Status; label: string; icon: LucideIcon }[] = [
  { key: "fresh", status: "new", label: "جديدة", icon: PackagePlus },
  { key: "pickedUp", status: "picked_up", label: "مستلمة من التاجر", icon: HandHelping },
  { key: "atWarehouse", status: "at_warehouse", label: "في المخزن", icon: Warehouse },
  { key: "inTransit", status: "in_transit", label: "بين الفروع", icon: Truck },
  { key: "outForDelivery", status: "out_for_delivery", label: "خرجت للتوصيل", icon: Bike },
];

/** كل الشحنات المفتوحة في شريط واحد، وعرض كل قطعة يتبع عددها، وتفتح قائمتها */
export function StageStrip({
  data,
  place,
  isToday,
  filters,
}: {
  data: Overview;
  place: string;
  isToday: boolean;
  filters: HomeFilters;
}) {
  const { now, flow } = data;
  const inPlace = `${filters.branchId ? `&atBranchId=${filters.branchId}` : ""}${
    filters.regionId ? `&regionId=${filters.regionId}` : ""
  }`;
  const open = STAGES.reduce((sum, stage) => sum + now[stage.key], 0);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <p>
          <span className="figure text-5xl">{formatNumber(open)}</span>{" "}
          <span className="text-lg font-medium">شحنة مفتوحة في {place} الآن</span>
        </p>
        <p className="flex flex-wrap gap-x-6 gap-y-1">
          <span>
            {isToday ? "سُلّمت اليوم" : "سُلّمت يومها"}{" "}
            <b className="figure">{formatNumber(flow.delivered)}</b>
          </span>
          <Compared label={TODAY_PROGRESS_LABEL} of={todayProgress} data={data} isToday={isToday} />
          <Compared
            label={ATTEMPT_SUCCESS_LABEL}
            of={attemptSuccess}
            data={data}
            isToday={isToday}
          />
        </p>
      </div>
      <ul className="flex gap-1.5 max-lg:flex-col">
        {STAGES.map(({ key, status, label, icon: Icon }, index) => {
          const waiting = status === "out_for_delivery";
          return (
            <li
              key={key}
              // الجذر يقرّب الأحجام، فتبقى أصغر مرحلة مقروءة
              style={{ flexGrow: Math.sqrt(now[key]) + Math.sqrt(open) * 0.35 + 1 }}
              className="min-w-0 basis-0"
            >
              <Link
                href={`/shipments?status=${status}${inPlace}`}
                className={clsx(
                  "flex h-full flex-col gap-1 px-7 py-4 lg:[clip-path:polygon(0_0,calc(100%-1.25rem)_0,100%_100%,1.25rem_100%)]",
                  index === 0 && "lg:[clip-path:polygon(0_0,100%_0,100%_100%,1.25rem_100%)]!",
                  index === 4 &&
                    "lg:[clip-path:polygon(0_0,calc(100%-1.25rem)_0,100%_100%,0_100%)]!",
                  waiting ? "bg-gold text-[#12163a]" : "bg-white/15 hover:bg-white/25",
                )}
              >
                <span className="flex items-center gap-2 font-semibold whitespace-nowrap">
                  <Icon aria-hidden className="size-4.5 shrink-0" />
                  {label}
                </span>
                <span className="figure text-3xl">{formatNumber(now[key])}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** نسبة اليوم وبجانبها نسبة اليوم الذي قبله */
function Compared({
  label,
  of,
  data,
  isToday,
}: {
  label: string;
  of: (day: DayFlow) => number | null;
  data: Overview;
  isToday: boolean;
}) {
  return (
    <span>
      {label} <b className="figure">{formatShare(of(data.flow))}</b>{" "}
      <span className="text-on-brand-muted">
        {isToday ? "أمس" : "قبله"} {formatShare(of(data.previous))}
      </span>
    </span>
  );
}
