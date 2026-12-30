import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  can,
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
import { useMe } from "@/lib/queries";

export type HomeFilters = Record<"regionId" | "branchId" | "day", string>;

const STAGES: { key: keyof Overview["now"]; status: Status; label: string; icon: LucideIcon }[] = [
  { key: "fresh", status: "new", label: "جديدة", icon: PackagePlus },
  { key: "pickedUp", status: "picked_up", label: "مستلمة من التاجر", icon: HandHelping },
  { key: "atWarehouse", status: "at_warehouse", label: "في المخزن", icon: Warehouse },
  { key: "inTransit", status: "in_transit", label: "بين الفروع", icon: Truck },
  { key: "outForDelivery", status: "out_for_delivery", label: "خرجت للتوصيل", icon: Bike },
];

/** كل مرحلة تفتح قائمتها. مقياس واحد من صفر إلى مئة، بصرف النظر عن طول الاسم. */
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
  const mayRead = can(useMe(), "shipments.read");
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
      <ul aria-label="مراحل الشحنات المفتوحة" className="grid grid-cols-6 gap-2 md:grid-cols-5">
        {STAGES.map(({ key, status, label, icon: Icon }, index) => {
          const share = open > 0 ? now[key] / open : null;
          const last = status === "out_for_delivery";
          return (
            <li
              key={key}
              className={clsx("min-w-0 md:col-span-1", index < 3 ? "col-span-2" : "col-span-3")}
            >
              <StageLink
                href={mayRead ? `/shipments?status=${status}${inPlace}` : null}
                className={clsx(
                  "group flex h-full flex-col gap-2 rounded-control border px-2.5 py-3 sm:px-4 motion-safe:transition-colors",
                  last
                    ? "border-gold/50 bg-gold/12 hover:bg-gold/20"
                    : "border-white/15 bg-white/7 hover:bg-white/15",
                )}
              >
                <span className="flex items-center gap-2 text-xs font-medium xl:text-sm">
                  <Icon
                    aria-hidden
                    className={clsx(
                      "size-4 shrink-0 max-lg:hidden",
                      last ? "text-gold" : "text-on-brand-muted",
                    )}
                  />
                  {status === "picked_up" ? (
                    <span>
                      مستلمة<span className="max-sm:sr-only"> من التاجر</span>
                    </span>
                  ) : (
                    label
                  )}
                </span>
                <span
                  className={clsx(
                    "mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5",
                    index < 3 && "max-sm:flex-col",
                  )}
                >
                  <span className={clsx("figure text-lg sm:text-2xl", last && "text-gold")}>
                    {formatNumber(now[key])}
                  </span>
                  {share !== null && (
                    <span className="text-xs text-on-brand-muted tabular-nums">
                      {formatShare(share)}
                    </span>
                  )}
                </span>
                <span aria-hidden className="h-1 overflow-hidden rounded-full bg-white/15">
                  <span
                    className={clsx(
                      "block h-full rounded-full",
                      last ? "bg-gold" : "bg-on-brand-muted group-hover:bg-white",
                    )}
                    style={{ width: `${(share ?? 0) * 100}%` }}
                  />
                </span>
              </StageLink>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function StageLink({
  href,
  ...props
}: {
  href: string | null;
  children: React.ReactNode;
  className: string;
}) {
  return href ? <Link prefetch={false} href={href} {...props} /> : <div {...props} />;
}
