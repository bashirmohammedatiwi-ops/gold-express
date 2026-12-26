"use client";

import {
  type CourierRow,
  counted,
  isoDayOf,
  type ScanSessionRow,
  type StoreWorkItem,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Dot, type DotTone, Panel } from "@/components/ui";
import { formatNumber, isoDate } from "@/lib/format";
import { courierRowsQuery, scanSessionsQuery, storeWorkQuery } from "@/lib/work-queries";

interface Step {
  label: string;
  text: string;
  tone: DotTone;
  href: string;
}

/** يوم الفرع خطوة بعد خطوة: ما تم، وما يجري، وما لم يبدأ */
export function DaySteps({ branchId }: { branchId: number }) {
  const work = useQuery(storeWorkQuery(branchId)).data;
  const couriers = useQuery(courierRowsQuery(branchId)).data;
  const stocktakes = useInfiniteQuery(scanSessionsQuery({ branchId, kind: "stocktake" })).data;
  if (!work || !couriers || !stocktakes) return null;
  const at = `?branchId=${branchId}`;
  const steps: Step[] = [
    { label: "الوارد", href: `/trips${at}&heading=in`, ...incoming(work) },
    { label: "خروج المندوبين", href: `/couriers${at}`, ...leaving(couriers) },
    { label: "الإقفال", href: `/couriers${at}`, ...closing(couriers) },
    {
      label: "الجرد",
      href: `/scans${at}&kind=stocktake`,
      ...stocktake(stocktakes.pages[0]?.items[0]),
    },
  ];
  return (
    <Panel>
      <ul className="grid grid-cols-2 lg:grid-cols-4">
        {steps.map(({ label, text, tone, href }) => (
          <li key={label}>
            <Link href={href} className="group block px-5 py-4">
              <Dot tone={tone} />
              <span className="mt-2 block font-semibold group-hover:text-link">{label}</span>
              <span className="text-xs text-muted">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

type State = Pick<Step, "text" | "tone">;

function incoming(work: StoreWorkItem[]): State {
  const trips = work.filter(({ kind }) => kind === "arrive");
  const waiting = trips.reduce((sum, trip) => sum + trip.waiting, 0);
  if (trips.length === 0) return { text: "لا رحلات قادمة", tone: "good" };
  return {
    text: `${counted(trips.length, "trip")}، ${formatNumber(waiting)} لم تُمسح`,
    tone: trips.some(({ isLate }) => isLate) ? "bad" : "warn",
  };
}

function leaving(couriers: CourierRow[]): State {
  const working = couriers.filter(({ isActive, onLeave }) => isActive && !onLeave).length;
  const started = couriers.filter(({ day }) => day === isoDate()).length;
  if (started === 0) return { text: "لم يبدأ", tone: "none" };
  return {
    text: `${formatNumber(started)} من ${formatNumber(working)}`,
    tone: started < working ? "warn" : "good",
  };
}

function closing(couriers: CourierRow[]): State {
  const days = couriers.filter(({ day }) => day !== null);
  const closed = days.filter(({ state }) => state === "closed").length;
  if (closed === 0) return { text: "لم يبدأ", tone: "none" };
  return {
    text: `${formatNumber(closed)} من ${formatNumber(days.length)}`,
    tone: closed < days.length ? "warn" : "good",
  };
}

function stocktake(last: ScanSessionRow | undefined): State {
  if (last && !last.closedAt) {
    return { text: `يجري، مُسح ${formatNumber(last.scanned)}`, tone: "warn" };
  }
  const isToday = last?.closedAt && isoDayOf(new Date(last.closedAt)) === isoDate();
  return isToday ? { text: "تم اليوم", tone: "good" } : { text: "لم يبدأ", tone: "none" };
}
