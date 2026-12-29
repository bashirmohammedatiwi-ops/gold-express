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
  return (
    <nav aria-label="أين الطلبات" className="grid grid-cols-4 gap-1.5 sm:gap-3">
      {PATH.map((place) => {
        const Icon = PLACE_ICONS[place];
        const isOpen = place === open;
        return (
          <Link
            key={place}
            href={ordersAt(place, place === "arrived" ? "today" : undefined, base)}
            aria-current={isOpen ? "page" : undefined}
            className={clsx(
              "flex min-h-21 flex-col items-center justify-center gap-0.5 rounded-control px-1 py-2.5 text-center sm:min-h-19 sm:flex-row sm:justify-start sm:gap-3.5 sm:px-4 sm:text-start",
              isOpen ? "on-panel" : "bg-white/10 hover:bg-white/18",
            )}
          >
            <Icon aria-hidden className={clsx("size-5 sm:size-6", !isOpen && "text-gold")} />
            <span className="min-w-0">
              <span className="figure block text-2xl leading-tight">
                {counts ? formatNumber(COUNTS[place](counts)) : "…"}
              </span>
              <span className="block text-[min(var(--text-xs),3.6vw)] leading-snug">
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
