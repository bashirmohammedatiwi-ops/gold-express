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
  PhoneCall,
  Route,
  ScanBarcode,
  SlidersHorizontal,
  Store,
  Truck,
  UserCheck,
  Users,
  Wallet,
} from "lucide-react";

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

/** شاشات القسم الواحد. file اسم ملف التنزيل حيث تضعه شاشة القسم لا الشاشة نفسها */
export interface Tab {
  href: string;
  label: string;
  needsAny: readonly Permission[];
  file?: string;
  /** على الشركة كلها، فلا يراها من نطاقه أضيق */
  isCompanyWide?: true;
}

const SEES_CASH: readonly Permission[] = ["cash.receive", "cash.approve", "money.read"];
const SEES_PAYOUTS: readonly Permission[] = [
  "payouts.prepare",
  "payouts.approve",
  "payouts.approve_large",
  "money.read",
];
export const seesMerchantMoney = (me: Me["user"]): boolean =>
  SEES_PAYOUTS.some((permission) => can(me, permission));
/** ما يفعله المحاسب بصندوقه غير المندوبين والتجار */
const BOX_TABS: readonly Tab[] = [
  { href: "/remit", label: "التوريد", needsAny: SEES_CASH },
  { href: "/box", label: "جرد الصندوق", needsAny: SEES_CASH },
  { href: "/expenses", label: "المصروفات", needsAny: SEES_CASH },
  { href: "/branch-days", label: "إقفال اليوم", needsAny: SEES_CASH },
];
const MONEY_TABS: readonly Tab[] = [
  { href: "/money", label: "أين النقد", needsAny: ["money.read"] },
  {
    href: "/cash",
    label: "المندوبون",
    needsAny: ["cash.receive", "couriers.supervise", "money.read"],
  },
  {
    href: "/payouts",
    label: "دفع التجار",
    needsAny: SEES_PAYOUTS,
  },
  ...BOX_TABS,
  { href: "/early-pay", label: "الدفع عند التسليم", needsAny: ["early_pay.decide"] },
  { href: "/advances", label: "السلف", needsAny: ["advances.decide"] },
  {
    href: "/ledger-checks",
    label: "الفحص الليلي",
    needsAny: ["money.read"],
    isCompanyWide: true,
  },
];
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
export const TEAM_TABS: readonly Tab[] = [
  { href: "/users", label: "الموظفون", needsAny: ["users.read"] },
  { href: "/users/shared-phones", label: "أرقام عند التجار", needsAny: ["system.manage"] },
];
const settings: Section = {
  href: "/settings",
  label: "الإعدادات",
  icon: SlidersHorizontal,
  needsAny: ["prices.read", "users.read", "audit.read"],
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
    covers: ["/couriers", "/dispatch"],
  },
  shipments,
  {
    href: "/trips",
    label: "العمليات",
    icon: ScanBarcode,
    needsAny: ["shipments.read"],
    covers: IN_STORE,
  },
  problems,
  money,
  merchants,
  team,
  settings,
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
    covers: IN_STORE,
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
    covers: [...IN_STORE, "/changes"],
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

/** قسم المال يُفتح على أول شاشة يراها صاحبه: من يعدّ لا يرى «أين النقد» */
export const sectionsOf = (me: Me["user"]): Section[] =>
  permitted(me, menuOf(me)).map((section) =>
    section === money ? { ...money, href: tabsOf(me, MONEY_TABS)[0]?.href ?? money.href } : section,
  );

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

const SEES_PICKUPS: readonly Permission[] = [
  "shipments.store",
  "couriers.supervise",
  "branches.read",
];
export const STORE_TABS: readonly Tab[] = [
  { href: "/store", label: "عمل المخزن", needsAny: ["branches.read"] },
  { href: "/pickups", label: "طلبات الاستلام", needsAny: SEES_PICKUPS },
  { href: "/handovers", label: "العد مع التجار", needsAny: SEES_PICKUPS },
  { href: "/trips", label: "الرحلات", needsAny: ["shipments.read"] },
  { href: "/bags", label: "الأكياس", needsAny: ["shipments.read"] },
  { href: "/scans", label: "سجل المسح", needsAny: ["branches.read"] },
  { href: "/stations", label: "المحطات", needsAny: ["branches.read"] },
];
export const PROBLEM_TABS: readonly Tab[] = [
  { href: "/follow-ups", label: "المتابعة", needsAny: ["shipments.follow_up"] },
  { href: "/tickets", label: "الدعم", needsAny: ["tickets.work", "audit.read"] },
  {
    href: "/changes",
    label: "التغييرات",
    needsAny: ["shipments.follow_up", "shipments.store", "audit.read"],
  },
  { href: "/cases", label: "القضايا", needsAny: ["shipments.read"] },
  {
    href: "/compensations",
    label: "التعويضات",
    needsAny: ["compensations.propose", "compensations.approve", "money.read"],
  },
  {
    href: "/charges",
    label: "تحميل الموظفين",
    needsAny: ["differences.decide", "cash.receive", "money.read"],
  },
];
export const MERCHANT_TABS: readonly Tab[] = [
  { href: "/merchants", label: "التجار", needsAny: ["merchants.read"] },
  { href: "/agreements", label: "الأسعار المتفق عليها", needsAny: ["prices.read"] },
];
export const SETTINGS_TABS: readonly Tab[] = [
  { href: "/settings/prices", label: "الأسعار", needsAny: ["prices.read"], file: "prices" },
  {
    href: "/settings/price-floors",
    label: "أقل سعر مسموح",
    needsAny: ["prices.read"],
    file: "price-floors",
  },
  { href: "/settings/areas", label: "المناطق", needsAny: ["branches.read"], file: "areas" },
  {
    href: "/settings/work-rules",
    label: "أرقام العمل والعطل",
    needsAny: ["branches.read"],
    file: "work-rules",
  },
  {
    href: "/settings/performance",
    label: "قياس أداء الفروع",
    needsAny: ["prices.read"],
    file: "fee-shares",
  },
  { href: "/settings/roles", label: "الأدوار", needsAny: ["users.read"], file: "roles" },
  { href: "/settings/audit", label: "سجل التغييرات", needsAny: ["audit.read"], file: "audit" },
  {
    href: "/settings/downloads",
    label: "سجل التنزيلات",
    needsAny: ["audit.read"],
    file: "downloads",
  },
];
