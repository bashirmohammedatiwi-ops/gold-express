import {
  BRANCH_ALERTS,
  type BranchAlert,
  type BranchAlertKind,
  can,
  type Overview,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarX,
  Clock,
  type LucideIcon,
  MapPinOff,
  PackageSearch,
  Route,
  Truck,
  UserRoundX,
  Warehouse,
} from "lucide-react";
import type { TileTone } from "@/components/ui";
import { dayName, defaultDay } from "@/features/dispatch/dispatch-day";
import { type Decision, usePeopleDecisions } from "@/features/home/decisions";
import { formatNumber, isoDate } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { branchAlertsQuery, dispatchQuery, workRulesQuery } from "@/lib/work-queries";

interface AlertLook {
  icon: LucideIcon;
  tone: TileTone;
  action: string;
  /** أين يُحل. الواحد يُفتح مباشرة */
  href: (branchId: number) => string;
  one?: (id: string) => string;
}
const couriers = (branchId: number) => `/couriers?branchId=${branchId}`;
const tripsIn = (branchId: number) => `/trips?branchId=${branchId}&heading=in`;
const courier = (id: string) => `/couriers/${id}`;
const trip = (id: string) => `/trips/${id}`;
const shipment = (number: string) => `/shipments/${number}`;

const LOOKS: Record<BranchAlertKind, AlertLook> = {
  day_not_closed: {
    icon: CalendarX,
    tone: "bad",
    action: "أقفلهم",
    href: (branchId) => `/closing?branchId=${branchId}`,
    one: courier,
  },
  late_trips: { icon: Truck, tone: "bad", action: "تتبّعها", href: tripsIn, one: trip },
  unmatched_trips: { icon: Truck, tone: "warn", action: "طابقها", href: tripsIn, one: trip },
  missing: {
    icon: PackageSearch,
    tone: "bad",
    action: "القضايا",
    href: (branchId) => `/cases?branchId=${branchId}`,
    one: shipment,
  },
  off_hours: {
    icon: Clock,
    tone: "bad",
    action: "وضّحها",
    href: (branchId) => `/shipments?status=delivered&offHours=true&atBranchId=${branchId}`,
    one: shipment,
  },
  not_accepted: { icon: UserRoundX, tone: "warn", action: "راجعهم", href: couriers, one: courier },
  kept_long: { icon: Clock, tone: "warn", action: "راجعها", href: couriers, one: shipment },
  not_reached: { icon: Clock, tone: "warn", action: "راجعها", href: couriers, one: shipment },
  idle: {
    icon: Warehouse,
    tone: "warn",
    action: "راجعها",
    href: (branchId) => `/shipments?status=at_warehouse&late=true&atBranchId=${branchId}`,
    one: shipment,
  },
  no_area: {
    icon: MapPinOff,
    tone: "warn",
    action: "حددها",
    href: (branchId) => `/shipments?needsArea=true&atBranchId=${branchId}`,
    one: shipment,
  },
};

const NAMED = 3;
function toDecision({ kind, count, first }: BranchAlert, branchId: number): Decision {
  const { icon, tone, action, href, one } = LOOKS[kind];
  const names = first.slice(0, NAMED).map(({ label }) => label);
  const [only] = first;
  return {
    key: kind,
    icon,
    tone,
    title: `${BRANCH_ALERTS[kind]}: ${formatNumber(count)}`,
    detail: names.join("، ") + (count > names.length ? "، وغيرها" : ""),
    action,
    href: count === 1 && one && only ? one(only.id) : href(branchId),
  };
}

/** ما ينتظر قراراً في الفرع: عمل اليوم أولاً، ثم توزيع القادم، ثم الأسعار والفريق */
export function useBranchDecisions(data: Overview, branchId: number): Decision[] {
  const me = useMe();
  const alerts = useQuery(branchAlertsQuery(branchId)).data ?? [];
  const calendar = useQuery(workRulesQuery(branchId)).data;
  const day = calendar ? defaultDay(calendar) : isoDate();
  const plan = useQuery({
    ...dispatchQuery(branchId, day),
    enabled: calendar !== undefined && can(me, "couriers.supervise"),
  }).data;
  const people = usePeopleDecisions(data, branchId);
  const unplanned: Decision[] =
    plan && plan.unplanned > 0
      ? [
          {
            key: "unplanned",
            icon: Route,
            tone: "warn",
            title: `شحنات بلا مندوب لتوزيع ${dayName(day)}: ${formatNumber(plan.unplanned)}`,
            detail: plan.areas
              .filter((area) => area.unplanned > 0)
              .slice(0, NAMED)
              .map((area) => `${area.areaName} ${formatNumber(area.unplanned)}`)
              .join("، "),
            action: "وزّعها",
            href: `/dispatch?branchId=${branchId}`,
          },
        ]
      : [];
  return [...alerts.map((alert) => toDecision(alert, branchId)), ...unplanned, ...people];
}
