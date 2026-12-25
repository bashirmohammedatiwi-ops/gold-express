import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  HandCoins,
  HandHeart,
  Receipt,
  Scale,
  ShieldAlert,
  Timer,
  UserX,
  Wallet,
} from "lucide-react";
import { waitsFor } from "@/features/transfers/transfer-list";
import { formatNumber } from "@/lib/format";
import {
  advancesQuery,
  earlyPaysQuery,
  expensesQuery,
  ledgerChecksQuery,
  payoutsQuery,
  transfersQuery,
} from "@/lib/money-queries";
import { useMe } from "@/lib/queries";
import {
  caseCountsQuery,
  chargesQuery,
  compensationsQuery,
  type Filters,
} from "@/lib/work-queries";
import type { Decision } from "./decisions";
import { useWaiting } from "./use-waiting";

/** الأثقل أولاً. at فلتر الفرع إن اختير */
const LOOKS = {
  ledger: {
    icon: ShieldAlert,
    tone: "bad",
    title: "الفحص الليلي وجد خللاً في الحسابات",
    detail: "راجع أرقامه قبل دفع أي مبلغ جديد",
    action: "افتحه",
    href: () => "/ledger-checks",
  },
  payouts: {
    icon: HandCoins,
    tone: "warn",
    title: "دفعات تجار تنتظر الموافقة",
    detail: "راجعها المحاسب. لا يوافق من أعدّها",
    action: "راجعها",
    href: (at) => `/payouts?view=approve${at}`,
  },
  cases: {
    icon: Scale,
    tone: "bad",
    title: "قضايا دورك فيها",
    detail: "بعد موعدها تنتقل إلى من فوقك",
    action: "افتحها",
    href: (at) => `/cases?view=mine${at}`,
  },
  compensations: {
    icon: HandHeart,
    tone: "warn",
    title: "تعويضات تجار تنتظر موافقتك",
    detail: "التاجر ينتظر حقه. لا يوافق من اقترحها",
    action: "راجعها",
    href: (at) => `/compensations?view=waiting${at}`,
  },
  charges: {
    icon: UserX,
    tone: "warn",
    title: "إجراءات تحميل موظف تنتظر قرارك",
    detail: "لا يقرر من بدأها، ولا يُخصم شيء قبل موافقته",
    action: "افتحها",
    href: (at) => `/charges?view=deciding${at}`,
  },
  answers: {
    icon: HandHeart,
    tone: "warn",
    title: "تجار لم يجيبوا عن تعويضهم",
    detail: "اسألهم: يقبلونه أو يعترضون",
    action: "افتحها",
    href: (at) => `/compensations?view=answer${at}`,
  },
  transfers: {
    icon: Wallet,
    tone: "warn",
    title: "نقد ينتظر شهادتك",
    detail: "لا يخرج الكيس ولا يُقفل الفرق قبلها",
    action: "افتحه",
    href: (at) => `/remit?show=open${at}`,
  },
  expenses: {
    icon: Receipt,
    tone: "warn",
    title: "مصروفات تنتظر موافقتك",
    detail: "لا تُدفع من الصندوق قبلها",
    action: "راجعها",
    href: (at) => `/expenses?status=requested${at}`,
  },
  earlyPaused: {
    icon: Timer,
    tone: "bad",
    title: "تجار أوقف النظام دفعهم عند التسليم",
    detail: "أعد التشغيل بعد زوال السبب، أو أنهِه",
    action: "قرّر فيها",
    href: () => "/early-pay?view=paused",
  },
  earlyRequested: {
    icon: Timer,
    tone: "warn",
    title: "طلبات دفع عند التسليم",
    detail: "معها رأي النظام وسببه",
    action: "راجعها",
    href: () => "/early-pay?view=requested",
  },
  advances: {
    icon: HandCoins,
    tone: "warn",
    title: "طلبات سلف لتجار",
    detail: "معها رأي الفرع والسقف المحسوب",
    action: "راجعها",
    href: () => "/advances?view=requested",
  },
} as const satisfies Record<
  string,
  Omit<Decision, "key" | "href"> & { href: (at: string) => string }
>;
type Subject = keyof typeof LOOKS;

/** ما ينتظر قرار هذا المستخدم في المال */
export function useMoneyDecisions(branchId: string | number): Decision[] {
  const at = branchId === "" ? "" : `&branchId=${branchId}`;
  const counts = useCounts(branchId);
  return (Object.keys(LOOKS) as Subject[]).flatMap((key) => {
    const { href, title, ...look } = LOOKS[key];
    const count = counts[key];
    return count === null ? [] : [{ key, ...look, title: `${title}: ${count}`, href: href(at) }];
  });
}

const hasActions = ({ actions }: { actions: readonly string[] }) => actions.length > 0;
const textOf = (count: number | undefined): string | null => (count ? formatNumber(count) : null);

function useCounts(branchId: string | number): Record<Subject, string | null> {
  const me = useMe();
  const inBranch: Filters = branchId === "" ? {} : { branchId };
  const isWhole = branchId === "" && me.scope === "company";
  const decidesEarly = isWhole && can(me, "early_pay.decide");
  const nights = useQuery({ ...ledgerChecksQuery, enabled: isWhole && can(me, "money.read") });
  const cases = useQuery({ ...caseCountsQuery(branchId), enabled: can(me, "cases.work") });
  return {
    ledger: textOf(nights.data?.[0]?.failures),
    payouts: useWaiting(
      payoutsQuery({ ...inBranch, view: "approve" }),
      can(me, "payouts.approve") || can(me, "payouts.approve_large"),
      ({ actions }) => actions.includes("approve"),
    ),
    cases: textOf(cases.data?.views.mine),
    compensations: useWaiting(
      compensationsQuery({ ...inBranch, view: "waiting" }),
      can(me, "compensations.approve"),
      ({ steps }) => steps.includes("approve"),
    ),
    charges: useWaiting(
      chargesQuery({ ...inBranch, view: "deciding" }),
      can(me, "differences.decide") && me.scope !== "branch",
      ({ steps }) => steps.includes("decide") || steps.includes("review"),
    ),
    // المدير يراها في التعويضات، ومن اقترحها يتصل بالتاجر
    answers: useWaiting(
      compensationsQuery({ ...inBranch, view: "answer" }),
      can(me, "compensations.propose") && !can(me, "compensations.approve"),
      ({ steps }) => steps.includes("accept"),
    ),
    transfers: useWaiting(
      transfersQuery({ ...inBranch, open: "true" }),
      can(me, "cash.approve") || can(me, "couriers.witness"),
      (transfer) => waitsFor(transfer) !== undefined,
    ),
    expenses: useWaiting(
      expensesQuery({ ...inBranch, status: "requested" }),
      can(me, "cash.approve"),
      hasActions,
    ),
    earlyPaused: useWaiting(earlyPaysQuery({ view: "paused" }), decidesEarly, hasActions),
    earlyRequested: useWaiting(earlyPaysQuery({ view: "requested" }), decidesEarly, hasActions),
    advances: useWaiting(
      advancesQuery({ view: "requested" }),
      isWhole && can(me, "advances.decide"),
      ({ actions }) => actions.includes("approve"),
    ),
  };
}
