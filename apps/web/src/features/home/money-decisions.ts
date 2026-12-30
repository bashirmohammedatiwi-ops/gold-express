import { CASE_KIND_LABELS, can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  HandCoins,
  HandHeart,
  PackageCheck,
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
import { closedTo } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import {
  caseCountsQuery,
  casesQuery,
  chargesQuery,
  companyGoodsQuery,
  compensationsQuery,
  type Filters,
} from "@/lib/work-queries";
import { type Health, track } from "./decision-health";
import type { Decision } from "./decisions";
import { type Line, useWaiting, type Waiting } from "./use-waiting";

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
  goods: {
    icon: PackageCheck,
    tone: "warn",
    title: "بضاعة للشركة تنتظر موافقتك",
    detail: "اقترح الفرع بيعها أو إتلافها",
    action: "راجعها",
    href: (at) => `/company-goods?view=deciding${at}`,
  },
  idleGoods: {
    icon: PackageCheck,
    tone: "warn",
    title: "بضاعة للشركة بلا قرار منذ شهر",
    detail: "دفعنا ثمنها، وقيمتها تنقص كلما بقيت",
    action: "راجعها",
    href: (at) => `/company-goods?view=stored&late=true${at}`,
  },
  charges: {
    icon: UserX,
    tone: "warn",
    title: "خصم على موظف ينتظر قرارك",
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
    detail: "لا يخرج الكيس ولا يُحسم الفرق قبلها",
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
  Omit<Decision, "key" | "href" | "first"> & { href: (at: string) => string }
>;
type Subject = keyof typeof LOOKS;

/** ما ينتظر قرار هذا المستخدم في المال */
export function useMoneyDecisions(
  health: Health,
  branchId: string | number,
  enabled = true,
): Decision[] {
  const at = branchId === "" ? "" : `&branchId=${branchId}`;
  const waiting = useAllWaiting(health, branchId, enabled);
  return (Object.keys(LOOKS) as Subject[]).flatMap((key) => {
    const { href, title, ...look } = LOOKS[key];
    const found = waiting[key];
    if (found === null) return [];
    const { count, first } = found;
    return [{ key, ...look, title: `${title}: ${count}`, first, href: href(at) }];
  });
}

const ownBranch = (row: { merchantName: string; branchName: string }): Line => [
  row.merchantName,
  row.branchName,
];
const hasActions = ({ actions }: { actions: readonly string[] }) => actions.length > 0;
const counted = (count: number | undefined): Waiting | null =>
  count ? { count: formatNumber(count), first: [] } : null;
/** صاحبه ومبلغه. ما لم يُحدد مبلغه بعد يُقال ذلك */
const priced = (name: string, amount: number | null): Line => [
  name,
  amount === null ? "لم يُحدد" : formatNumber(amount),
];

function useAllWaiting(
  health: Health,
  branchId: string | number,
  enabled: boolean,
): Record<Subject, Waiting | null> {
  const me = useMe();
  const source = (key: Subject) => {
    const href = LOOKS[key].href(branchId === "" ? "" : `&branchId=${branchId}`);
    return { label: LOOKS[key].title, href, closed: !!closedTo(me, href.split("?")[0] ?? href) };
  };
  const inBranch: Filters = branchId === "" ? {} : { branchId };
  const isWhole = enabled && branchId === "" && me.scope === "company";
  const decidesEarly = isWhole && can(me, "early_pay.decide");
  const decidesGoods = enabled && me.scope === "company" && can(me, "compensations.approve");
  const maySeeLedger = isWhole && can(me, "money.read");
  const nights = useQuery({ ...ledgerChecksQuery, enabled: maySeeLedger });
  track(health, "الفحص الليلي", maySeeLedger, nights);
  const scope = useTicketScope();
  const maySeeCases = !!scope && enabled && can(me, "cases.work") && can(me, "shipments.read");
  const counts = useQuery({
    ...caseCountsQuery(
      me.scope === "branch" && String(me.branchId) === String(branchId) ? "" : branchId,
      scope,
      "",
      undefined,
      me.id,
    ),
    enabled: maySeeCases,
  });
  track(health, LOOKS.cases.title, maySeeCases, counts);
  const caseCount =
    maySeeCases && counts.isSuccess && !counts.isPaused ? counts.data?.views.mine : undefined;
  const mine = useWaiting(
    health,
    source("cases"),
    casesQuery({ ...inBranch, view: "mine" }, scope, me.id),
    Boolean(caseCount),
    () => true,
    (item) => [CASE_KIND_LABELS[item.kind], item.branchName ?? "الإدارة العامة"],
    true,
  );
  return {
    ledger:
      maySeeLedger && nights.isSuccess && !nights.isPaused
        ? counted(nights.data?.[0]?.failures)
        : null,
    payouts: useWaiting(
      health,
      source("payouts"),
      payoutsQuery({ ...inBranch, view: "approve" }),
      enabled && (can(me, "payouts.approve") || can(me, "payouts.approve_large")),
      ({ actions }) => actions.includes("approve"),
      ({ merchantName, amount }) => priced(merchantName, amount),
    ),
    // العدد من السيرفر كاملاً، والقائمة لأول ثلاث منها
    cases: caseCount ? { count: formatNumber(caseCount), first: mine?.first ?? [] } : null,
    compensations: useWaiting(
      health,
      source("compensations"),
      compensationsQuery({ ...inBranch, view: "waiting" }),
      enabled && can(me, "compensations.approve"),
      ({ steps }) => steps.includes("approve"),
      ({ merchantName, amount }) => priced(merchantName, amount),
    ),
    goods: useWaiting(
      health,
      source("goods"),
      companyGoodsQuery({ ...inBranch, view: "deciding" }),
      decidesGoods,
      ({ steps }) => steps.includes("approve"),
      ({ merchantName, cost }) => priced(merchantName, cost),
    ),
    idleGoods: useWaiting(
      health,
      source("idleGoods"),
      companyGoodsQuery({ ...inBranch, view: "stored", late: "true" }),
      decidesGoods,
      () => true,
      ({ merchantName, storeName, branchName }) => [merchantName, storeName ?? branchName],
    ),
    charges: useWaiting(
      health,
      source("charges"),
      chargesQuery({ ...inBranch, view: "deciding" }),
      enabled && can(me, "differences.decide") && me.scope !== "branch",
      ({ steps }) => steps.includes("decide") || steps.includes("review"),
      ({ userName, amount }) => priced(userName, amount),
    ),
    // المدير يراها في التعويضات، ومن اقترحها يتصل بالتاجر
    answers: useWaiting(
      health,
      source("answers"),
      compensationsQuery({ ...inBranch, view: "answer" }),
      enabled && can(me, "compensations.propose") && !can(me, "compensations.approve"),
      ({ steps }) => steps.includes("accept"),
      ({ merchantName, amount }) => priced(merchantName, amount),
    ),
    transfers: useWaiting(
      health,
      source("transfers"),
      transfersQuery({ ...inBranch, open: "true" }),
      enabled && (can(me, "cash.approve") || can(me, "couriers.witness")),
      (transfer) => waitsFor(transfer) !== undefined,
      ({ branchName, senderName }) => [branchName, senderName ?? "بلا مرسل بعد"],
    ),
    expenses: useWaiting(
      health,
      source("expenses"),
      expensesQuery({ ...inBranch, status: "requested" }),
      enabled && can(me, "cash.approve"),
      hasActions,
      ({ preparedByName, amount }) => priced(preparedByName, amount),
    ),
    earlyPaused: useWaiting(
      health,
      source("earlyPaused"),
      earlyPaysQuery({ view: "paused" }),
      decidesEarly,
      hasActions,
      ownBranch,
    ),
    earlyRequested: useWaiting(
      health,
      source("earlyRequested"),
      earlyPaysQuery({ view: "requested" }),
      decidesEarly,
      hasActions,
      ownBranch,
    ),
    advances: useWaiting(
      health,
      source("advances"),
      advancesQuery({ view: "requested" }),
      isWhole && can(me, "advances.decide"),
      ({ actions }) => actions.includes("approve"),
      ({ merchantName, amount }) => priced(merchantName, amount),
    ),
  };
}
