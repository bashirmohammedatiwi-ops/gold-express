import { type AgreementCounts, can, type Overview, PRICE_NOTICE_DAYS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarClock,
  Clock,
  Handshake,
  KeyRound,
  ListChecks,
  type LucideIcon,
  MapPinOff,
  ShieldAlert,
  TrendingDown,
  UserRoundX,
  UserX,
} from "lucide-react";
import type { TileTone } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { agreementCountsQuery, useMe } from "@/lib/queries";
import { useMoneyDecisions } from "./money-decisions";

export interface Decision {
  key: string;
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  detail: string;
  action: string;
  href: string;
}

/** ما ينتظر فعلاً من صاحب الشاشة، الأثقل أولاً. كل سطر يفتح مكان الحل */
export function useDecisions(data: Overview, branchId: string | number): Decision[] {
  return [
    ...useMoneyDecisions(branchId),
    ...aboutShipments(data, branchId),
    ...usePeopleDecisions(data, branchId),
  ];
}

/** الأسعار والفريق، وهي نفسها في الرئيسية وفي يوم الفرع */
export function usePeopleDecisions(data: Overview, branchId: string | number): Decision[] {
  const me = useMe();
  const agreements = useQuery({ ...agreementCountsQuery, enabled: can(me, "prices.read") }).data;
  return [
    // أعداد الاتفاقات على كل نطاق المستخدم، فلا تظهر عند اختيار فرع واحد من فروعه
    ...(agreements && (!branchId || me.branchId !== null) ? aboutAgreements(agreements) : []),
    ...aboutTeam(data, branchId),
  ];
}

function aboutShipments({ now, mostLate }: Overview, branchId: string | number): Decision[] {
  const at = branchId ? `&atBranchId=${branchId}` : "";
  const inBranch = branchId ? `&branchId=${branchId}` : "";
  const items: Decision[] = [];
  if (now.late > 0) {
    items.push({
      key: "late",
      icon: Clock,
      tone: "bad",
      title: `شحنات بلا حركة منذ أكثر من يوم: ${formatNumber(now.late)}`,
      detail:
        !branchId && mostLate
          ? `أكثرها في ${mostLate.name}: ${formatNumber(mostLate.late)}`
          : "تبقى مفتوحة حتى يحركها أحد",
      action: "راجعها",
      href: `/shipments?late=true${at}`,
    });
  }
  if (now.needsArea > 0) {
    items.push({
      key: "area",
      icon: MapPinOff,
      tone: "warn",
      title: `شحنات بلا منطقة: ${formatNumber(now.needsArea)}`,
      detail: "عنوانها غير واضح، ولا تُنقل ولا تُحسب أجرتها قبل تحديدها",
      action: "حددها",
      href: `/shipments?needsArea=true${inBranch}`,
    });
  }
  return items;
}

function aboutAgreements(counts: AgreementCounts): Decision[] {
  const { pending, ending, belowFloor, pendingLists } = counts;
  const items: Decision[] = [];
  if (pending > 0) {
    items.push({
      key: "agreements-pending",
      icon: Handshake,
      tone: "warn",
      title: `أسعار متفق عليها تنتظر الموافقة: ${formatNumber(pending)}`,
      detail: "لا يوافق عليه من أعدّه",
      action: "راجعها",
      href: "/agreements?show=pending",
    });
  }
  if (pendingLists > 0) {
    items.push({
      key: "lists-pending",
      icon: ListChecks,
      tone: "warn",
      title: `تجار ينتظرون الموافقة على قائمة أسعار: ${formatNumber(pendingLists)}`,
      detail: "لا يوافق عليه من طلبه",
      action: "راجعهم",
      href: "/merchants?pending=price_list",
    });
  }
  if (belowFloor > 0) {
    items.push({
      key: "agreements-below",
      icon: TrendingDown,
      tone: "warn",
      title: `اتفاقات سارية تحت أقل سعر مسموح: ${formatNumber(belowFloor)}`,
      detail: "يبقى سارياً حتى تعيد التفاوض أو تنهيه",
      action: "راجعها",
      href: "/agreements?show=below_floor",
    });
  }
  if (ending > 0) {
    items.push({
      key: "agreements-ending",
      icon: CalendarClock,
      tone: "brand",
      title: `اتفاقات تنتهي خلال ${PRICE_NOTICE_DAYS} يوماً: ${formatNumber(ending)}`,
      detail: "بعد نهايته يرجع التاجر إلى قائمته أو السعر العام",
      action: "جدّدها",
      href: "/agreements?show=ending",
    });
  }
  return items;
}

/** لمن يحق له رؤية الفريق فقط */
function aboutTeam({ team, withoutManager }: Overview, branchId: string | number): Decision[] {
  const items: Decision[] = [];
  if (!team) return items;
  const inBranch = branchId ? `&branchId=${branchId}` : "";
  const { count, first } = withoutManager;
  if (first) {
    items.push({
      key: "manager",
      icon: UserX,
      tone: "warn",
      title: count === 1 ? `${first.name} بلا مدير` : `فروع بلا مدير: ${formatNumber(count)}`,
      detail: "أضف مديراً حتى يدير موظفيه بنفسه",
      action: "عيّن مديراً",
      href: count === 1 ? `/users?branchId=${first.id}` : "/branches?show=headless",
    });
  }
  if (team.mfaResets > 0) {
    items.push({
      key: "resets",
      icon: KeyRound,
      tone: "warn",
      title: `مرات إعادة ضبط التحقق بخطوتين خلال يوم: ${formatNumber(team.mfaResets)}`,
      detail: "تأكد أن أصحاب الحسابات هم من طلبوا ذلك",
      action: "السجل",
      href: "/settings/audit?group=user",
    });
  }
  if (team.withoutMfa > 0) {
    items.push({
      key: "mfa",
      icon: ShieldAlert,
      tone: "brand",
      title: `حسابات إدارية أو مالية بلا تحقق بخطوتين: ${formatNumber(team.withoutMfa)}`,
      detail: "النظام يطلبه منهم عند أول دخول",
      action: "الحسابات",
      href: `/users?status=active&pending=mfa${inBranch}`,
    });
  }
  if (team.neverSignedIn > 0) {
    items.push({
      key: "never",
      icon: UserRoundX,
      tone: "brand",
      title: `حسابات لم تدخل بعد: ${formatNumber(team.neverSignedIn)}`,
      detail: "تأكد أن أصحابها استلموا كلمة السر المؤقتة",
      action: "الحسابات",
      href: `/users?status=active&pending=first_login${inBranch}`,
    });
  }
  return items;
}
