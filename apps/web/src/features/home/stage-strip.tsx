import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  type Overview,
  type Status,
  TODAY_PROGRESS_LABEL,
  todayProgress,
} from "@dahab/shared";
import clsx from "clsx";
import { Bike, HandHelping, type LucideIcon, PackagePlus, Truck, Warehouse } from "lucide-react";
import Link from "next/link";
import { Headline } from "@/components/ui";
import { formatNumber, formatShare } from "@/lib/format";

export type HomeFilters = Record<"regionId" | "branchId" | "day", string>;

const STAGES: {
  key: keyof Overview["now"];
  status: Status;
  label: string;
  /** في ثلث عرض الهاتف */
  short?: string;
  icon: LucideIcon;
}[] = [
  { key: "fresh", status: "new", label: "جديدة", icon: PackagePlus },
  {
    key: "pickedUp",
    status: "picked_up",
    label: "مستلمة من التاجر",
    short: "مستلمة",
    icon: HandHelping,
  },
  { key: "atWarehouse", status: "at_warehouse", label: "في المخزن", icon: Warehouse },
  { key: "inTransit", status: "in_transit", label: "بين الفروع", icon: Truck },
  { key: "outForDelivery", status: "out_for_delivery", label: "خرجت للتوصيل", icon: Bike },
];

/** الأبعد عن الزبون أفتح، ويبقى الأبيض مقروءاً على أفتحها */
const SHADES = ["bg-white/24", "bg-white/19", "bg-white/14", "bg-white/9"];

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
  const { now, flow, previous } = data;
  const before = isToday ? "أمس" : "قبله";
  const inPlace = `${filters.branchId ? `&atBranchId=${filters.branchId}` : ""}${
    filters.regionId ? `&regionId=${filters.regionId}` : ""
  }`;
  const open = STAGES.reduce((sum, stage) => sum + now[stage.key], 0);
  return (
    <>
      <Headline
        value={formatNumber(open)}
        label={`شحنة مفتوحة في ${place} الآن`}
        figures={[
          {
            label: isToday ? "سُلّمت اليوم" : "سُلّمت يومها",
            value: formatNumber(flow.delivered),
            note: `${before} ${formatNumber(previous.delivered)}`,
          },
          {
            label: TODAY_PROGRESS_LABEL,
            value: formatShare(todayProgress(flow)),
            note: `${before} ${formatShare(todayProgress(previous))}`,
          },
          {
            label: ATTEMPT_SUCCESS_LABEL,
            value: formatShare(attemptSuccess(flow)),
            note: `${before} ${formatShare(attemptSuccess(previous))}`,
          },
        ]}
      />
      {/* على الهاتف ثلاثة في السطر، فلا تختفي الأهم خلف طرف الشاشة */}
      <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:flex">
        {STAGES.map(({ key, status, label, short, icon: Icon }, index) => {
          return (
            <li
              key={key}
              // الجذر يقرّب الأحجام، فتبقى أصغر مرحلة مقروءة
              style={{ flexGrow: Math.sqrt(now[key]) + Math.sqrt(open) * 0.35 + 1 }}
              className="min-w-0 basis-0 max-sm:last:col-span-2 xl:min-w-fit"
            >
              <Link
                href={`/shipments?status=${status}${inPlace}`}
                className={clsx(
                  "flex h-full flex-col gap-1 px-7 py-3 max-lg:rounded-control max-lg:px-3 max-lg:py-2 lg:[clip-path:polygon(0_0,calc(100%-1.25rem)_0,100%_100%,1.25rem_100%)]",
                  index === 0 && "lg:[clip-path:polygon(0_0,100%_0,100%_100%,1.25rem_100%)]!",
                  index === 4 &&
                    "lg:[clip-path:polygon(0_0,calc(100%-1.25rem)_0,100%_100%,0_100%)]!",
                  SHADES[index] ? [SHADES[index], "hover:bg-white/30"] : "bg-gold text-on-gold",
                )}
              >
                <span className="flex items-center gap-2 whitespace-nowrap max-lg:text-xs lg:max-xl:whitespace-normal">
                  <Icon aria-hidden className="size-4.5 shrink-0 max-lg:hidden" />
                  {short ? (
                    <>
                      <span className="lg:hidden">{short}</span>
                      <span className="max-lg:hidden">{label}</span>
                    </>
                  ) : (
                    label
                  )}
                </span>
                <span className="flex items-baseline gap-2">
                  <span className="figure text-xl lg:text-2xl">{formatNumber(now[key])}</span>
                  {open > 0 && <span className="text-xs">{formatShare(now[key] / open)}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
