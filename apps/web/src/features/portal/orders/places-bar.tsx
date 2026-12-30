"use client";

import { OWN_PLACES, type OwnPlace, type OwnShipmentCounts } from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { formatNumber } from "@/lib/format";
import { aboutHim, asIs, PATH, PLACE_ICONS } from "./where";

export const ordersAt = (place: OwnPlace, mark?: string, base = "/orders") =>
  `${base}?place=${place}${mark ? `&mark=${mark}` : ""}`;

const COUNTS: Record<(typeof PATH)[number], (counts: OwnShipmentCounts) => number> = {
  yours: ({ yours }) => yours,
  company: ({ company }) => company,
  courier: ({ courier }) => courier,
  arrived: ({ deliveredToday }) => deliveredToday,
};

/**
 * الأماكن الأربعة على الأزرق، بترتيب الطريق. كل عدد يفتح طلباته، والمفتوح الآن أبيض.
 * «وصل» يعدّ اليوم وحده، فعدد كل ما وصل منذ البداية لا يقول شيئاً.
 */
export function PlacesBar({
  counts,
  open,
  base,
}: {
  counts: OwnShipmentCounts | undefined;
  open?: OwnPlace | undefined;
  /** شاشة طلبات غير طلباته */
  base?: string;
}) {
  const say = base ? aboutHim : asIs;
  const compact = !counts || PATH.every((place) => COUNTS[place](counts) < 1000);
  return (
    <nav
      aria-label="أين الطلبات"
      aria-busy={!counts}
      className={clsx(
        "grid gap-1.5 sm:gap-2.5",
        compact ? "grid-cols-4" : "grid-cols-2 md:grid-cols-4",
      )}
    >
      {PATH.map((place) => {
        const Icon = PLACE_ICONS[place];
        const isOpen = place === open;
        return (
          <Link
            key={place}
            href={ordersAt(place, place === "arrived" ? "today" : undefined, base)}
            aria-current={isOpen ? "page" : undefined}
            className={clsx(
              "group relative flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-control border px-1 py-3 text-center xl:flex-row xl:justify-start xl:gap-3 xl:px-4 xl:text-start",
              isOpen
                ? "on-panel border-transparent shadow-ticket"
                : "border-white/15 bg-white/7 hover:border-white/35 hover:bg-white/15",
            )}
          >
            <span
              className={clsx(
                "grid size-9 shrink-0 place-items-center rounded-full xl:size-11",
                isOpen ? "bg-gold text-on-gold" : "bg-side/50 text-gold group-hover:bg-side",
              )}
            >
              <Icon aria-hidden className="size-5 xl:size-6" />
            </span>
            <span className="min-w-0 max-w-full">
              <span className="figure block text-xl leading-tight wrap-anywhere sm:text-2xl">
                {counts ? formatNumber(COUNTS[place](counts)) : "…"}
              </span>
              <span className="block mt-0.5 text-xs leading-snug wrap-anywhere sm:text-sm">
                {say(OWN_PLACES[place])}
                {place === "arrived" && " اليوم"}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
