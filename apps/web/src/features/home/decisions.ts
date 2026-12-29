import {
  type AgreementCounts,
  type BranchFilter,
  can,
  type MerchantApprovals,
  type Overview,
  PRICE_NOTICE_DAYS,
  type WaitingAnnouncement,
  type WaitingCommission,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  CalendarClock,
  Clock,
  Download,
  Handshake,
  KeyRound,
  ListChecks,
  LockOpen,
  type LucideIcon,
  MapPinOff,
  Megaphone,
  PhoneCall,
  ShieldAlert,
  TrendingDown,
  UserRoundX,
  UserX,
} from "lucide-react";
import type { TileTone } from "@/components/ui";
import { waitingAnnouncementsQuery } from "@/features/messages/queries";
import { queryString } from "@/lib/api";
import { exportRequestsQuery } from "@/lib/file-queries";
import { formatNumber, pastDay } from "@/lib/format";
import {
  agreementCountsQuery,
  merchantApprovalsQuery,
  useMe,
  waitingCommissionsQuery,
} from "@/lib/queries";
import { useMoneyDecisions } from "./money-decisions";
import { type Line, useWaiting } from "./use-waiting";

export interface Decision {
  key: string;
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  detail: string;
  action: string;
  href: string;
  /** أول ثلاثة مما يفتحه، حيث وصلت مع العدد */
  first?: Line[];
  /** أو فلتر قائمة الشحنات التي يفتحها، فتُسأل حين يُختار السطر */
  shipments?: Record<string, string>;
  /** أو أي الفروع، وتُسأل كذلك */
  branches?: { show: BranchFilter; regionId: string };
}

/** ما ينتظر فعلاً من صاحب الشاشة، الأثقل أولاً. كل سطر يفتح مكان الحل */
export function useDecisions(
  data: Overview,
  { branchId, regionId }: { branchId: string; regionId: string },
): Decision[] {
  return [
    ...aboutClosing(data, regionId),
    ...useMoneyDecisions(branchId),
    ...aboutShipments(data, branchId),
    ...usePeopleDecisions(data, branchId, regionId),
  ];
}

/** نقد يوم انتهى ولم يُجرد ولم يعتمده أحد */
function aboutClosing({ unclosed }: Overview, regionId: string): Decision[] {
  const [branch] = unclosed?.first ?? [];
  if (!unclosed || !branch) return [];
  const { count, first, day } = unclosed;
  const when = pastDay(day);
  const names = first.map(({ name }) => name).join("، ");
  return [
    {
      key: "unclosed",
      icon: LockOpen,
      tone: "bad",
      ...(count === 1
        ? {
            title: `${branch.name} لم ينتهِ يومه ${when}`,
            detail: "عمل فيه المندوبون، ونقده لم يُجرد ولم يُعتمد",
          }
        : {
            title: `فروع لم ينتهِ يومها ${when}: ${formatNumber(count)}`,
            detail: count > first.length ? `${names}، وغيرها` : names,
            branches: { show: "unclosed", regionId },
          }),
      action: "راجعها",
      href:
        count === 1
          ? `/branch-days?branchId=${branch.id}`
          : `/branches${queryString({ show: "unclosed", regionId })}`,
    },
  ];
}

/** الأسعار والفريق، وهي نفسها في الرئيسية وفي يوم الفرع */
export function usePeopleDecisions(
  data: Overview,
  branchId: string | number,
  regionId = "",
): Decision[] {
  const me = useMe();
  const agreements = useQuery({ ...agreementCountsQuery, enabled: can(me, "prices.read") }).data;
  const downloads = useWaiting(exportRequestsQuery, can(me, "exports.approve"), () => true);
  const calls = useQuery({
    ...merchantApprovalsQuery,
    enabled: can(me, "merchants.write") && me.scope === "company",
  }).data;
  const commissions = useQuery({
    ...waitingCommissionsQuery,
    enabled: can(me, "partners.write") && me.scope === "company",
  }).data;
  const announcements = useQuery({
    ...waitingAnnouncementsQuery,
    enabled: can(me, "messages.manage"),
  }).data;
  return [
    ...(calls ? aboutCalls(calls) : []),
    ...aboutCommissions(commissions?.filter(({ isMine }) => !isMine) ?? []),
    ...aboutAnnouncements(announcements?.filter(({ isMine }) => !isMine) ?? []),
    ...(downloads ? [aboutDownloads(downloads.count)] : []),
    // أعداد الاتفاقات على كل نطاق المستخدم، فلا تظهر عند اختيار فرع واحد من فروعه
    ...(agreements && (!branchId || me.branchId !== null) ? aboutAgreements(agreements) : []),
    ...aboutTeam(data, branchId, regionId),
  ];
}

/** حساب التاجر وماله واقفان حتى نتصل به، والموافقة للإدارة العامة وحدها */
function aboutCalls({ activations, payees }: MerchantApprovals): Decision[] {
  const mine = activations.filter(({ isMine }) => !isMine).length + payees.length;
  if (mine === 0) return [];
  return [
    {
      key: "merchant-calls",
      icon: PhoneCall,
      tone: "warn",
      title: `تجار ينتظرون اتصالنا: ${formatNumber(mine)}`,
      detail: "لا يعمل حسابهم كاملاً ولا يخرج مالهم قبله",
      action: "اتصل بهم",
      href: "/merchants/approvals",
    },
  ];
}

/** واحدة بعد واحدة: بعد قرارها تظهر التي بعدها */
function aboutCommissions([first, ...others]: WaitingCommission[]): Decision[] {
  if (!first) return [];
  return [
    {
      key: "commissions",
      icon: Handshake,
      tone: "warn",
      title: `عمولة شريك تنتظر موافقتك: ${first.partnerName}`,
      detail:
        others.length > 0
          ? `وبعدها ${formatNumber(others.length)} لشركاء غيره`
          : "أعدّها زميل، ولا تسري قبل موافقتك",
      action: "راجعها",
      href: `/merchants/${first.partnerId}`,
    },
  ];
}

function aboutAnnouncements([first, ...others]: WaitingAnnouncement[]): Decision[] {
  if (!first) return [];
  return [
    {
      key: "announcements",
      icon: Megaphone,
      tone: "warn",
      title: `إعلان للتجار ينتظر موافقتك: ${first.title}`,
      detail:
        others.length > 0
          ? `ومعه ${formatNumber(others.length)} غيره`
          : "كتبه زميل، ولا يخرج قبل موافقتك",
      action: "اقرأه",
      href: "/announcements",
    },
  ];
}

const aboutDownloads = (count: string): Decision => ({
  key: "downloads",
  icon: Download,
  tone: "warn",
  title: `تنزيل فوق حد اليوم ينتظر موافقتك: ${count}`,
  detail: "قوائم فيها بيانات زبائن. الموافقة لملف واحد",
  action: "راجعه",
  href: "/files",
});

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
      shipments: { late: "true", ...(branchId && { atBranchId: String(branchId) }) },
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
      shipments: { needsArea: "true", ...(branchId && { branchId: String(branchId) }) },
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
function aboutTeam(
  { team, withoutManager }: Overview,
  branchId: string | number,
  regionId: string,
): Decision[] {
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
      ...(count === 1
        ? { href: `/users?branchId=${first.id}` }
        : {
            href: `/branches${queryString({ show: "headless", regionId })}`,
            branches: { show: "headless", regionId },
          }),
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
