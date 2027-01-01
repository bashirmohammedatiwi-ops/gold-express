import {
  BRANCH_ALERTS,
  type BranchAlert,
  type BranchAlertKind,
  can,
  counted,
  type Overview,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Banknote,
  CalendarX,
  ClipboardList,
  Clock,
  Flag,
  HandCoins,
  Handshake,
  ImageOff,
  KeyRound,
  type LucideIcon,
  MapPinOff,
  PackageCheck,
  PackageOpen,
  PackageSearch,
  Pencil,
  Route,
  Scale,
  Siren,
  Smartphone,
  Truck,
  Undo2,
  Unplug,
  UserRoundX,
  Warehouse,
} from "lucide-react";
import type { TileTone } from "@/components/ui";
import { dayName, defaultDay } from "@/features/dispatch/dispatch-day";
import { type Health, track } from "@/features/home/decision-health";
import { type Decision, usePeopleDecisions } from "@/features/home/decisions";
import { useMoneyDecisions } from "@/features/home/money-decisions";
import { formatNumber, isoDate, namedDay } from "@/lib/format";
import { closedTo } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { branchAlertsQuery, dispatchQuery, workRulesQuery } from "@/lib/work-queries";

interface AlertLook {
  icon: LucideIcon;
  tone: TileTone;
  action: string;
  /** أين يُحل. الواحد يُفتح مباشرة */
  href: (branchId: number, idleHours?: number) => string;
  one?: (id: string) => string;
}
const couriers = (branchId: number) => `/couriers?branchId=${branchId}`;
const tripsIn = (branchId: number) => `/trips?branchId=${branchId}&heading=in`;
const courier = (id: string) => `/couriers/${id}`;
const trip = (id: string) => `/trips/${id}`;
const shipment = (number: string) => `/shipments/${number}`;

const LOOKS: Record<BranchAlertKind, AlertLook> = {
  courier_reports: { icon: Siren, tone: "bad", action: "ردّ الآن", href: couriers },
  day_not_closed: {
    icon: CalendarX,
    tone: "bad",
    action: "أنهِ أيامهم",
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
  substitute_codes: {
    icon: KeyRound,
    tone: "warn",
    action: "راجعها",
    href: couriers,
    one: shipment,
  },
  late_photos: { icon: ImageOff, tone: "warn", action: "راجعها", href: couriers, one: shipment },
  off_hours: {
    icon: Clock,
    tone: "bad",
    action: "وضّحها",
    href: (branchId) => `/shipments?status=delivered&offHours=true&atBranchId=${branchId}`,
    one: shipment,
  },
  not_accepted: { icon: UserRoundX, tone: "warn", action: "راجعهم", href: couriers, one: courier },
  carrier_news: {
    icon: Handshake,
    tone: "bad",
    action: "احسمها",
    href: () => "/carriers",
    one: shipment,
  },
  kept_long: { icon: Clock, tone: "warn", action: "راجعها", href: couriers, one: shipment },
  not_returned: { icon: Undo2, tone: "bad", action: "راجعها", href: couriers, one: shipment },
  not_reached: { icon: Clock, tone: "warn", action: "راجعها", href: couriers, one: shipment },
  idle: {
    icon: Warehouse,
    tone: "warn",
    action: "راجعها",
    href: (branchId, hours) =>
      hours
        ? `/shipments?atBranchId=${branchId}&idleHours=${hours}`
        : `/shipments?atBranchId=${branchId}&status=at_warehouse`,
    one: shipment,
  },
  no_area: {
    icon: MapPinOff,
    tone: "warn",
    action: "حددها",
    href: (branchId) => `/shipments?needsArea=true&status=at_warehouse&atBranchId=${branchId}`,
    one: shipment,
  },
  branch_day_open: {
    icon: CalendarX,
    tone: "bad",
    action: "أنهِه",
    href: (branchId) => `/branch-days?branchId=${branchId}`,
  },
  cash_over_limit: {
    icon: Banknote,
    tone: "warn",
    action: "اعتمد التوريد",
    href: (branchId) => `/remit?branchId=${branchId}`,
  },
  late_transfers: {
    icon: Truck,
    tone: "bad",
    action: "تتبّعه",
    href: (branchId) => `/remit?branchId=${branchId}`,
    one: (id) => `/remit/${id}`,
  },
  new_devices: { icon: Smartphone, tone: "warn", action: "قرّر", href: couriers },
  value_checks: {
    icon: PackageCheck,
    tone: "warn",
    action: "قرّر",
    href: (branchId) => `/pickups?branchId=${branchId}`,
  },
  late_pickups: {
    icon: PackageOpen,
    tone: "bad",
    action: "أسندها",
    href: (branchId) => `/pickups?view=late&branchId=${branchId}`,
  },
  open_pickups: {
    icon: PackageOpen,
    tone: "warn",
    action: "أسندها",
    href: (branchId) => `/pickups?branchId=${branchId}`,
  },
  late_counts: {
    icon: ClipboardList,
    tone: "bad",
    action: "راجعها",
    href: (branchId) => `/handovers?branchId=${branchId}`,
    one: (id) => `/handovers/${id}`,
  },
  stopped_links: {
    icon: Unplug,
    tone: "warn",
    action: "اتصل بالتاجر",
    href: () => "/merchants",
    one: (id) => `/merchants/${id}`,
  },
  left_partners: {
    icon: Handshake,
    tone: "warn",
    action: "قرّر",
    href: () => "/merchants",
    one: (id) => `/merchants/${id}/money`,
  },
  late_changes: {
    icon: Pencil,
    tone: "bad",
    action: "أكّدها",
    href: (branchId) => `/changes?branchId=${branchId}`,
  },
  late_payouts: {
    icon: HandCoins,
    tone: "bad",
    action: "تتبّعها",
    href: (branchId) => `/payouts?branchId=${branchId}`,
  },
  cash_cases: {
    icon: Scale,
    tone: "bad",
    action: "قرّر فيها",
    href: (branchId) => `/cases?branchId=${branchId}`,
  },
  box_flags: {
    icon: Flag,
    tone: "warn",
    action: "راجعها",
    href: (branchId) => `/box?branchId=${branchId}`,
  },
};

const NAMED = 3;
function toDecision({ kind, count, first, idleHours }: BranchAlert, branchId: number): Decision {
  const { icon, tone, action, href, one } = LOOKS[kind];
  // اليوم الذي لم ينتهِ رقمه تاريخه، وأكثره أمس
  const names = first
    .slice(0, NAMED)
    .map(({ id, label }) => (kind === "branch_day_open" ? `منذ ${namedDay(String(id))}` : label));
  const [only] = first;
  return {
    key: kind,
    icon,
    tone,
    title: `${BRANCH_ALERTS[kind]}: ${formatNumber(count)}`,
    detail:
      (kind === "idle" && idleHours ? `أكثر من ${counted(idleHours, "hour", "object")} · ` : "") +
      names.join("، ") +
      (count > names.length ? "، وغيرها" : ""),
    action,
    href: count === 1 && one && only ? one(only.id) : href(branchId, idleHours),
  };
}

/** ما ينتظر قراراً في الفرع: عمل اليوم أولاً، ثم توزيع القادم، ثم الأسعار والفريق */
export function useBranchDecisions(health: Health, data: Overview, branchId: number): Decision[] {
  const me = useMe();
  const scope = useTicketScope();
  const inScope = !!scope && (me.scope !== "branch" || me.branchId === branchId);
  const mayAlert =
    inScope &&
    (can(me, "branches.read") ||
      can(me, "shipments.store") ||
      can(me, "couriers.witness") ||
      can(me, "couriers.supervise"));
  const alertQuery = useQuery({ ...branchAlertsQuery(branchId, scope, me.id), enabled: mayAlert });
  track(health, "تنبيهات الفرع", mayAlert, alertQuery);
  const alerts =
    mayAlert && alertQuery.isSuccess && !alertQuery.isPaused && !alertQuery.isPlaceholderData
      ? alertQuery.data
      : [];
  const mayPlan = inScope && can(me, "couriers.supervise") && can(me, "branches.read");
  const calendarQuery = useQuery({ ...workRulesQuery(branchId), enabled: mayPlan });
  track(health, "تقويم التوزيع", mayPlan, calendarQuery);
  const calendar =
    mayPlan &&
    calendarQuery.isSuccess &&
    !calendarQuery.isPaused &&
    !calendarQuery.isPlaceholderData
      ? calendarQuery.data
      : undefined;
  const day = calendar ? defaultDay(calendar) : isoDate();
  const shouldFetchPlan = calendar !== undefined;
  const planQuery = useQuery({
    ...dispatchQuery(branchId, day),
    enabled: shouldFetchPlan,
  });
  track(health, "خطة التوزيع", shouldFetchPlan, planQuery);
  const plan =
    shouldFetchPlan && planQuery.isSuccess && !planQuery.isPaused && !planQuery.isPlaceholderData
      ? planQuery.data
      : undefined;
  const money = useMoneyDecisions(health, branchId, inScope);
  const people = usePeopleDecisions(health, data, branchId);
  if (!inScope) return [];
  const unplanned: Decision[] =
    mayPlan && plan && plan.unplanned > 0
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
  return [
    ...alerts
      // للمدير سطر واحد بما يستطيع أن يقرره منها
      .filter(({ kind }) => kind !== "cash_cases" || !money.some(({ key }) => key === "cases"))
      .filter(
        ({ kind }) =>
          kind !== "courier_reports" || can(me, "couriers.supervise") || can(me, "cases.decide"),
      )
      .filter(({ kind }) => kind !== "new_devices" || can(me, "users.write"))
      .map((alert) => toDecision(alert, branchId))
      // من لا يوافق يعرف لماذا ينتظر مندوبه، ولا نقول له «قرّر»
      .map((decision) =>
        decision.key === "value_checks" && !can(me, "pickups.approve")
          ? { ...decision, action: "تابعها" }
          : decision,
      ),
    ...money,
    ...unplanned,
    ...people,
  ].filter(({ href }) => {
    const path = href.split("?")[0] ?? href;
    if (
      (path.startsWith("/shipments/") || path.startsWith("/trips/")) &&
      !can(me, "shipments.read")
    )
      return false;
    if (path.startsWith("/merchants/") && !can(me, "merchants.read")) return false;
    return !closedTo(me, path);
  });
}
