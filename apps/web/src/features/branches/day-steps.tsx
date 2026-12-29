"use client";

import {
  type CourierRow,
  counted,
  isoDayOf,
  type Overview,
  type ScanSessionRow,
  type StoreWorkItem,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { StepsLine } from "@/components/steps-line";
import { formatNumber, isoDate } from "@/lib/format";
import { closedTo } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { courierRowsQuery, scanSessionsQuery, storeWorkQuery } from "@/lib/work-queries";

/** يوم الفرع خطوة بعد خطوة. الذهبية أول ما لم يكتمل، وما بعدها يُقرأ من ملاحظته */
export function DaySteps({ branchId, flow }: { branchId: number; flow: Overview["flow"] }) {
  const me = useMe();
  const work = useQuery(storeWorkQuery(branchId)).data;
  const couriers = useQuery(courierRowsQuery(branchId)).data;
  const stocktakes = useInfiniteQuery(scanSessionsQuery({ branchId, kind: "stocktake" })).data;
  if (!work || !couriers || !stocktakes) return null;
  const at = `?branchId=${branchId}`;
  const steps = [
    { label: "الوارد", href: `/trips${at}&heading=in`, ...incoming(work) },
    { label: "الخروج", href: `/couriers${at}`, ...leaving(couriers) },
    { label: "التوصيل", href: `/couriers${at}`, ...delivering(flow) },
    { label: "رجوع المندوبين", href: `/closing${at}`, ...closing(couriers) },
    {
      label: "الجرد",
      href: `/scans${at}&kind=stocktake`,
      ...stocktake(stocktakes.pages[0]?.items[0]),
    },
  ];
  const now = steps.findIndex(({ progress }) => progress !== "done");
  return (
    <StepsLine
      label="خطوات اليوم"
      steps={steps.map(({ progress, href, ...step }, index) => ({
        ...step,
        ...(!closedTo(me, href.split("?")[0] ?? href) ? { href } : {}),
        state: progress === "done" ? "done" : index === now ? "now" : "next",
      }))}
    />
  );
}

interface State {
  note: string;
  progress: "done" | "going" | "waiting";
}

const partOf = (done: number, all: number): State =>
  done === 0
    ? { note: "لم يبدأ", progress: "waiting" }
    : {
        note: `${formatNumber(done)} من ${formatNumber(all)}`,
        progress: done < all ? "going" : "done",
      };

function incoming(work: StoreWorkItem[]): State {
  const trips = work.filter(({ kind }) => kind === "arrive");
  const waiting = trips.reduce((sum, trip) => sum + trip.waiting, 0);
  if (trips.length === 0) return { note: "لا رحلات قادمة", progress: "done" };
  // أمامه خُمس عرض الهاتف، وما بقي للمسح أهم من عدد الرحلات
  return {
    note: waiting > 0 ? `${formatNumber(waiting)} لم تُمسح` : counted(trips.length, "trip"),
    progress: "going",
  };
}

const leaving = (couriers: CourierRow[]): State =>
  partOf(
    couriers.filter(({ day }) => day === isoDate()).length,
    couriers.filter(({ isActive, onLeave }) => isActive && !onLeave).length,
  );

const delivering = ({ deliveredOfOut, outForDelivery }: Overview["flow"]): State =>
  partOf(deliveredOfOut, outForDelivery);

function closing(couriers: CourierRow[]): State {
  const days = couriers.filter(({ day }) => day !== null);
  return partOf(days.filter(({ state }) => state === "closed").length, days.length);
}

function stocktake(last: ScanSessionRow | undefined): State {
  if (last && !last.closedAt) {
    return { note: `يجري، مُسح ${formatNumber(last.scanned)}`, progress: "going" };
  }
  const isToday = last?.closedAt && isoDayOf(new Date(last.closedAt)) === isoDate();
  return isToday
    ? { note: "تم اليوم", progress: "done" }
    : { note: "لم يبدأ", progress: "waiting" };
}
