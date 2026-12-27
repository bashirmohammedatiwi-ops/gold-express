import { can, type Me, type Permission } from "@dahab/shared";
import {
  Banknote,
  Building2,
  HandCoins,
  Headset,
  House,
  LifeBuoy,
  type LucideIcon,
  Package,
  PackageOpen,
  PhoneCall,
  Route,
  ScanBarcode,
  ShieldAlert,
  SlidersHorizontal,
  Store,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";
import {
  BOX_TABS,
  CASE_TABS,
  FOLLOW_TABS,
  MONEY_TABS,
  MOVES_BRANCHES,
  PROBLEM_TABS,
  SEES_CASH,
  SEES_PAYOUTS,
  type Tab,
} from "./nav-tabs";

export interface Section {
  href: string;
  label: string;
  /** تحت الإبهام في الهاتف، حيث لا يتسع الاسم كاملاً */
  short?: string;
  icon: LucideIcon;
  /** تكفي واحدة منها ليظهر القسم */
  needsAny: readonly Permission[];
  /** شاشات أخرى داخل القسم نفسه */
  covers?: readonly string[];
}

export const seesMerchantMoney = (me: Me["user"]): boolean =>
  SEES_PAYOUTS.some((permission) => can(me, permission));
const paths = (tabs: readonly Tab[]) => tabs.map(({ href }) => href);

const IN_STORE = ["/store", "/pickups", "/handovers", "/trips", "/bags", "/scans", "/stations"];

const shipments: Section = {
  href: "/shipments",
  label: "الشحنات",
  icon: Package,
  needsAny: ["shipments.read"],
};
const closing: Section = {
  href: "/closing",
  label: "تأكيد الإقفال",
  icon: UserCheck,
  needsAny: ["couriers.witness"],
};
const merchants: Section = {
  href: "/merchants",
  label: "التجار",
  icon: Store,
  needsAny: ["merchants.read"],
  covers: ["/agreements"],
};
const team: Section = { href: "/users", label: "الفريق", icon: Users, needsAny: ["users.read"] };
const settings: Section = {
  href: "/settings",
  label: "الإعدادات",
  icon: SlidersHorizontal,
  needsAny: ["prices.read", "users.read", "audit.read"],
};
/** يظهر لفرع لم ينتقل بعد من النظام القديم، ويختفي بعد نقله */
const moving: Section = {
  href: "/openings",
  label: "نقل الفرع",
  icon: PackageOpen,
  needsAny: [...MOVES_BRANCHES, "cash.receive", "couriers.witness", "shipments.store"],
};

const problems: Section = {
  href: "/cases",
  label: "المشاكل",
  icon: Headset,
  needsAny: ["shipments.read"],
  covers: ["/compensations", "/follow-ups", "/tickets", "/support", "/changes", "/charges"],
};
const money: Section = {
  href: "/money",
  label: "المال",
  icon: Wallet,
  needsAny: [...SEES_CASH, "couriers.supervise"],
  covers: paths(MONEY_TABS),
};

const followUp: Section = {
  href: "/follow-ups",
  label: "المتابعة",
  icon: Headset,
  needsAny: ["shipments.follow_up", "tickets.work", "audit.read"],
  covers: [...paths(FOLLOW_TABS), "/support"],
};
const cases: Section = {
  href: "/cases",
  label: "القضايا",
  icon: ShieldAlert,
  needsAny: ["shipments.read"],
  covers: paths(CASE_TABS),
};

/**
 * أربع قوائم بترتيب التصميم، وفيها الأقسام المبنية فقط. قسم جديد يعني سطراً هنا.
 * هذا للترتيب لا للحماية: المنع الحقيقي في السيرفر.
 */
const COMPANY: readonly Section[] = [
  { href: "/", label: "الرئيسية", icon: House, needsAny: ["dashboard.use"] },
  {
    href: "/branches",
    label: "الفروع",
    icon: Building2,
    needsAny: ["branches.read"],
    covers: ["/couriers", "/dispatch", "/carriers"],
  },
  shipments,
  {
    href: "/trips",
    label: "العمليات",
    icon: ScanBarcode,
    needsAny: ["shipments.read"],
    covers: IN_STORE,
  },
  followUp,
  cases,
  money,
  merchants,
  team,
  { ...settings, covers: ["/openings"] },
];
const BRANCH: readonly Section[] = [
  {
    href: "/",
    label: "يوم الفرع",
    icon: House,
    needsAny: ["dashboard.use"],
    covers: ["/couriers"],
  },
  { href: "/dispatch", label: "التوزيع", icon: Route, needsAny: ["couriers.supervise"] },
  shipments,
  {
    href: "/store",
    label: "المخزن",
    icon: ScanBarcode,
    needsAny: ["shipments.store"],
    covers: [...IN_STORE, "/carriers"],
  },
  closing,
  money,
  problems,
  merchants,
  team,
  settings,
];
const STORE: readonly Section[] = [
  {
    href: "/store",
    label: "العمل",
    icon: ScanBarcode,
    needsAny: ["shipments.store"],
    covers: [...IN_STORE, "/changes", "/carriers"],
  },
  { ...closing, covers: ["/couriers"] },
  shipments,
];

const CASHIER: readonly Section[] = [
  {
    href: "/cash",
    label: "إقفال المندوبين",
    short: "المندوبون",
    icon: Banknote,
    needsAny: ["cash.receive"],
  },
  {
    href: "/payouts",
    label: "دفع التجار",
    icon: HandCoins,
    needsAny: ["payouts.prepare"],
    covers: ["/merchants"],
  },
  {
    href: "/remit",
    label: "توريد اليوم",
    icon: Truck,
    needsAny: ["cash.receive"],
    covers: paths(BOX_TABS),
  },
  shipments,
  problems,
];

/** متابعة الشحنات المتعثرة: مهمة بعد مهمة */
const FOLLOW: readonly Section[] = [
  {
    href: "/follow-ups/task",
    label: "المهمة الآن",
    icon: PhoneCall,
    needsAny: ["shipments.follow_up"],
    covers: ["/follow-ups"],
  },
  shipments,
  {
    href: "/support",
    label: "الدعم الآن",
    short: "الدعم",
    icon: LifeBuoy,
    needsAny: ["tickets.work"],
    covers: ["/tickets"],
  },
  { ...problems, covers: ["/compensations", "/changes"] },
  merchants,
];

/** يتابع ولا يدير أحداً */
export const worksInFollowUp = (me: Me["user"]): boolean =>
  can(me, "shipments.follow_up") && !can(me, "users.read");

/** موظف المخزن: يمسح ويشهد، ولا يدير الفرع. أول شاشته قائمة عمله */
export const worksInStore = (me: Me["user"]): boolean =>
  me.scope === "branch" && can(me, "shipments.store") && !can(me, "couriers.supervise");

/** محاسب الفرع: يعدّ ويدفع ويورّد، ولا يدير المندوبين */
export const worksAtCashDesk = (me: Me["user"]): boolean =>
  me.scope === "branch" && can(me, "cash.receive") && !can(me, "couriers.supervise");

const permitted = <T extends { needsAny: readonly Permission[] }>(
  me: Me["user"],
  all: readonly T[],
) => all.filter(({ needsAny }) => needsAny.some((permission) => can(me, permission)));

function menuOf(me: Me["user"]): readonly Section[] {
  if (worksInFollowUp(me)) return FOLLOW;
  if (me.scope !== "branch") return COMPANY;
  if (worksAtCashDesk(me)) return CASHIER;
  return worksInStore(me) ? STORE : BRANCH;
}

/** يُفتح القسم على أول شاشة يراها صاحبه: من يعدّ لا يرى «أين النقد»، والمدقق لا يأخذ مهمة متابعة */
const FIRST_OF = new Map([
  [money, MONEY_TABS],
  [followUp, FOLLOW_TABS],
]);
export const sectionsOf = (me: Me["user"]): Section[] =>
  permitted(me, me.isMoving ? [moving, ...menuOf(me)] : menuOf(me)).map((section) => ({
    ...section,
    href: tabsOf(me, FIRST_OF.get(section) ?? [])[0]?.href ?? section.href,
  }));

/** القسم المفتوح من قسمَي المشاكل، باسمه في قائمة القارئ */
export function problemsAt(
  me: Me["user"],
  pathname: string,
): { title: string; tabs: readonly Tab[] } {
  if (menuOf(me) !== COMPANY) return { title: problems.label, tabs: PROBLEM_TABS };
  return isInSection(pathname, cases)
    ? { title: cases.label, tabs: CASE_TABS }
    : { title: followUp.label, tabs: FOLLOW_TABS };
}

const isUnder = (pathname: string, href: string): boolean =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
export const isInSection = (pathname: string, { href, covers = [] }: Section): boolean =>
  [href, ...covers].some((path) => isUnder(pathname, path));

export const tabsOf = (me: Me["user"], tabs: readonly Tab[]): Tab[] =>
  permitted(me, tabs).filter(({ isCompanyWide }) => !isCompanyWide || me.scope === "company");

/** قائمة المحاسب فيها المندوبون والتجار، فلا يتكرران فوق الشاشة */
export function moneyTabsAt(me: Me["user"], pathname: string): readonly Tab[] {
  if (!worksAtCashDesk(me)) return MONEY_TABS;
  return paths(BOX_TABS).includes(pathname) ? BOX_TABS : [];
}
