import { can, type Me, onlyEnters, onlyReads, type Permission, REPORTS } from "@dahab/shared";
import {
  Banknote,
  Building2,
  ChartColumn,
  FileSpreadsheet,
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
  Waypoints,
} from "lucide-react";
import {
  BOX_TABS,
  BRANCH_TABS,
  CASE_TABS,
  CHANGE_TAB,
  DISPATCH_TABS,
  FOLLOW_TABS,
  FOLLOW_WORK_TABS,
  MERCHANT_TABS,
  MONEY_TABS,
  MOVES_BRANCHES,
  OFF_MENU_TABS,
  OPERATION_TABS,
  REPORT_TABS,
  SEES_CASH,
  SEES_PAYOUTS,
  SETTINGS_TABS,
  SHIPMENT_TABS,
  STORE_TABS,
  SUPPORT_WORK_TABS,
  type Tab,
  TEAM_TABS,
} from "./nav-tabs";

interface MenuItem {
  href: string;
  label: string;
  /** تحت الإبهام في الهاتف، حيث لا يتسع الاسم كاملاً */
  short?: string;
  icon: LucideIcon;
  /** تكفي واحدة منها ليظهر القسم */
  needsAny: readonly Permission[];
  /** شاشاته. تظهر تحته في القائمة، وشريطاً على الهاتف */
  tabs?: readonly Tab[];
  /** له صفحة تعرض شاشاته بطاقات، فيُفتح عليها */
  hasCards?: true;
  /** شاشاته كثيرة ومجموعة في صفحته، فلا تُسرد في القائمة ولا في الشريط */
  isLong?: true;
  /** شاشات أخرى داخله لا اسم لها في القائمة */
  covers?: readonly string[];
}

/** قسم في قائمة أحدهم، وما يحق له من شاشاته */
export interface Section extends MenuItem {
  screens: readonly Tab[];
}

export const seesMerchantMoney = (me: Me["user"]): boolean =>
  SEES_PAYOUTS.some((permission) => can(me, permission));

const shipments: MenuItem = {
  href: "/shipments",
  label: "إدارة الطلبات",
  short: "الطلبات",
  icon: Package,
  needsAny: ["shipments.read"],
  tabs: SHIPMENT_TABS,
};
/** تفصل الكتابة عن البحث لمن لديه الشاشتان. تسبق إدارة الطلبات لأن مسار الكتابة متفرع منها. */
const dataEntry: MenuItem = {
  href: "/shipments/entry",
  label: "إدخال البيانات",
  short: "إدخال",
  icon: FileSpreadsheet,
  needsAny: ["shipments.write"],
  tabs: SHIPMENT_TABS.filter((tab) => tab.href !== "/shipments"),
};
const orders: MenuItem = {
  ...shipments,
  tabs: SHIPMENT_TABS.filter((tab) => tab.href === "/shipments"),
};
const closing: MenuItem = {
  href: "/closing",
  label: "رجوع المندوبين",
  icon: UserCheck,
  needsAny: ["couriers.witness"],
};
const merchants: MenuItem = {
  href: "/merchants",
  label: "إدارة التجار",
  short: "التجار",
  icon: Store,
  needsAny: ["merchants.read"],
  tabs: MERCHANT_TABS,
};
const team: MenuItem = {
  href: "/users",
  label: "الموظفون",
  icon: Users,
  needsAny: ["users.read"],
  tabs: TEAM_TABS,
};
const settings: MenuItem = {
  href: "/settings",
  label: "الإعدادات",
  icon: SlidersHorizontal,
  needsAny: ["prices.read", "users.read", "audit.read"],
  tabs: SETTINGS_TABS,
  hasCards: true,
};
/** لمن يدير أو يحاسب أو يتابع. موظف المخزن تقريره سجل فحص الباركود */
const reports: MenuItem = {
  href: "/reports",
  label: "التقارير",
  icon: ChartColumn,
  needsAny: ["branches.read"],
  tabs: REPORT_TABS,
  hasCards: true,
  isLong: true,
};
/** يظهر لفرع لم ينتقل بعد من النظام القديم، ويختفي بعد نقله */
const moving: MenuItem = {
  href: "/openings",
  label: "نقل الفرع",
  icon: PackageOpen,
  needsAny: [...MOVES_BRANCHES, "cash.receive", "couriers.witness", "shipments.store"],
};

const problems: MenuItem = {
  href: "/cases",
  label: "المتابعة والقضايا",
  short: "المتابعة",
  icon: Headset,
  needsAny: ["shipments.read"],
  tabs: [...FOLLOW_TABS, ...CASE_TABS],
  covers: ["/support"],
};
const money: MenuItem = {
  href: "/money",
  label: "القسم المالي",
  short: "المالية",
  icon: Wallet,
  needsAny: [...SEES_CASH, "couriers.supervise"],
  tabs: MONEY_TABS,
};

const followUp: MenuItem = {
  href: "/follow-ups",
  label: "المتابعة",
  icon: Headset,
  needsAny: ["shipments.follow_up", "tickets.work", "audit.read"],
  tabs: FOLLOW_TABS,
  covers: ["/support"],
};
const cases: MenuItem = {
  href: "/cases",
  label: "القضايا",
  icon: ShieldAlert,
  needsAny: ["shipments.read"],
  tabs: CASE_TABS,
};

/**
 * قائمة لكل عمل بترتيب التصميم، وفيها الأقسام المبنية فقط. قسم جديد يعني سطراً هنا.
 * هذا للترتيب لا للحماية: المنع الحقيقي في السيرفر.
 */
const COMPANY: readonly MenuItem[] = [
  { href: "/", label: "الرئيسية", icon: House, needsAny: ["dashboard.use"] },
  {
    href: "/branches",
    label: "الفروع",
    icon: Building2,
    needsAny: ["branches.read"],
    tabs: BRANCH_TABS,
    covers: ["/dispatch"],
  },
  dataEntry,
  orders,
  {
    href: "/trips",
    label: "العمليات",
    icon: ScanBarcode,
    needsAny: ["shipments.read"],
    tabs: OPERATION_TABS,
  },
  followUp,
  cases,
  money,
  reports,
  merchants,
  team,
  { ...settings, covers: ["/openings"] },
];
const BRANCH: readonly MenuItem[] = [
  {
    href: "/",
    label: "الرئيسية",
    icon: House,
    needsAny: ["dashboard.use"],
  },
  dataEntry,
  orders,
  {
    href: "/store",
    label: "العمليات",
    icon: ScanBarcode,
    needsAny: ["shipments.store"],
    tabs: STORE_TABS,
  },
  {
    href: "/dispatch",
    label: "الأسطول",
    icon: Route,
    needsAny: ["couriers.supervise"],
    tabs: DISPATCH_TABS,
  },
  closing,
  money,
  problems,
  reports,
  merchants,
  team,
  settings,
];
const STORE: readonly MenuItem[] = [
  {
    href: "/store",
    label: "العمليات",
    icon: ScanBarcode,
    needsAny: ["shipments.store"],
    tabs: STORE_TABS,
    covers: ["/changes"],
  },
  { ...closing, covers: ["/couriers"] },
  shipments,
];

const CASHIER: readonly MenuItem[] = [
  {
    href: "/cash",
    label: "حسابات المندوبين",
    short: "استلام النقد",
    icon: Banknote,
    needsAny: ["cash.receive"],
  },
  {
    href: "/payouts",
    label: "حسابات التاجر",
    short: "التاجر",
    icon: HandCoins,
    needsAny: ["payouts.prepare"],
    covers: ["/merchants"],
  },
  {
    href: "/remit",
    label: "التوريد",
    icon: Truck,
    needsAny: ["cash.receive"],
    tabs: BOX_TABS,
  },
  shipments,
  problems,
  reports,
];

/** متابعة الشحنات المتعثرة: مهمة بعد مهمة */
const FOLLOW: readonly MenuItem[] = [
  {
    href: "/follow-ups/task",
    label: "المهمة الآن",
    icon: PhoneCall,
    needsAny: ["shipments.follow_up"],
    tabs: FOLLOW_WORK_TABS,
  },
  shipments,
  {
    href: "/support",
    label: "الدعم الآن",
    short: "الدعم",
    icon: LifeBuoy,
    needsAny: ["tickets.work"],
    tabs: SUPPORT_WORK_TABS,
  },
  { ...problems, tabs: [CHANGE_TAB, ...CASE_TABS], covers: [] },
  merchants,
  reports,
];

const home: MenuItem = {
  href: "/",
  label: "الرئيسية",
  icon: House,
  needsAny: ["dashboard.use"],
};
/** المحاسب العام: توريد الفروع أولاً، ثم أرقام الشركة. نقد المندوبين يُعدّ في الفروع */
const ACCOUNTS: readonly MenuItem[] = [
  home,
  { ...money, href: "/remit", tabs: MONEY_TABS.filter(({ href }) => href !== "/cash") },
  reports,
  shipments,
  merchants,
  { ...cases, label: "التعويضات والخصم", tabs: CASE_TABS.filter(({ href }) => href !== "/cases") },
];
/** من يتابع ولا يعمل: أرقام وأسماء، ولا شاشة فيها عمل ينتظره */
const WATCH: readonly MenuItem[] = [
  // من الرئيسية يفتح الفرع ومندوبيه
  { ...home, covers: ["/branches", "/couriers"] },
  {
    href: "/reports/map",
    label: REPORTS.map.label,
    short: "الخريطة",
    icon: Waypoints,
    needsAny: REPORTS.map.permissions,
  },
  reports,
  shipments,
  merchants,
];
/** كاتب الشحنات: الوصل، ثم الملف، ثم ما كتبه */
const ENTRY: readonly MenuItem[] = [
  {
    href: "/shipments/entry",
    label: "إدخال البيانات",
    tabs: SHIPMENT_TABS.filter((tab) => tab.href === "/shipments/entry"),
    short: "إدخال",
    icon: ScanBarcode,
    needsAny: ["shipments.write"],
  },
  {
    href: "/shipments/files",
    label: "إدخال أكسل",
    short: "أكسل",
    icon: FileSpreadsheet,
    needsAny: ["shipments.write"],
  },
  orders,
  merchants,
];

/** يكتب شحنات فرعه، ولا يخزنها ولا يوزعها */
const worksAtEntry = (me: Me["user"]): boolean => me.scope === "branch" && onlyEnters(me);

/** يستلم توريد الفروع ويقرأ أرقام الشركة، ولا يدير موظفيها */
export const worksInAccounts = (me: Me["user"]): boolean =>
  me.scope === "company" &&
  can(me, "cash.receive") &&
  can(me, "money.read") &&
  !can(me, "users.write");

/** يتابع ولا يدير أحداً */
const worksInFollowUp = (me: Me["user"]): boolean =>
  can(me, "shipments.follow_up") && !can(me, "users.read");

/** موظف المخزن: يمسح ويشهد، ولا يدير الفرع. أول شاشته قائمة عمله */
export const worksInStore = (me: Me["user"]): boolean =>
  me.scope === "branch" && can(me, "shipments.store") && !can(me, "couriers.supervise");

/** محاسب الفرع: يعدّ ويدفع ويورّد، ولا يدير المندوبين */
export const worksAtCashDesk = (me: Me["user"]): boolean =>
  me.scope === "branch" && can(me, "cash.receive") && !can(me, "couriers.supervise");

/** أول ما يفتحه كل عمل: المتابعة مهمتها، والمخزن قائمة المسح، والمحاسب نقد المندوبين، والكاتب وصله */
export function homeOf(me: Me["user"]): string {
  if (worksInFollowUp(me)) return "/follow-ups/task";
  if (worksInStore(me)) return "/store";
  if (worksAtEntry(me)) return "/shipments/entry";
  return worksAtCashDesk(me) ? "/cash" : "/";
}

const permitted = <T extends { needsAny: readonly Permission[]; isCompanyWide?: true }>(
  me: Me["user"],
  all: readonly T[],
) =>
  all.filter(
    ({ needsAny, isCompanyWide }) =>
      needsAny.some((permission) => can(me, permission)) &&
      (!isCompanyWide || me.scope === "company"),
  );

function menuOf(me: Me["user"]): readonly MenuItem[] {
  if (worksInFollowUp(me)) return FOLLOW;
  if (worksInAccounts(me)) return ACCOUNTS;
  if (me.scope !== "branch") return onlyReads(me) ? WATCH : COMPANY;
  if (worksAtEntry(me)) return ENTRY;
  if (worksAtCashDesk(me)) return CASHIER;
  return worksInStore(me) ? STORE : BRANCH;
}

/** يُفتح القسم على أول شاشة يراها صاحبه: من يعدّ لا يرى «أين النقد»، والمدقق لا يأخذ مهمة متابعة */
export const sectionsOf = (me: Me["user"]): Section[] =>
  permitted(me, me.isMoving ? [moving, ...menuOf(me)] : menuOf(me)).map((item) => {
    const screens = permitted(me, item.tabs ?? []);
    const opensItself =
      !item.tabs || item.hasCards || screens.some(({ href }) => href === item.href);
    return { ...item, screens, href: opensItself ? item.href : (screens[0]?.href ?? item.href) };
  });

/** شاشات خارج القائمة تحق له */
export const offMenuOf = (me: Me["user"]): Tab[] =>
  permitted(me, menuOf(me) === WATCH ? [...OFF_MENU_TABS, ...TEAM_TABS] : OFF_MENU_TABS);

const EVERY_SCREEN: readonly Pick<Tab, "href" | "label" | "needsAny" | "isCompanyWide">[] = [
  ...[moving, ...COMPANY, ...BRANCH, ...STORE, ...CASHIER, ...FOLLOW, ...ENTRY].flatMap((item) =>
    // القسم الذي له شاشات يُفتح على إحداها، فصلاحيته صلاحيتها
    item.tabs && !item.hasCards ? item.tabs : [item, ...(item.tabs ?? [])],
  ),
  ...OFF_MENU_TABS,
];

/**
 * الشاشة التي فتحها برابط وليست من عمله، أو undefined. ما لا نعرفه، كصفحة شحنة، يجيب عنه السيرفر.
 * الشاشة الواحدة قد تكون في أكثر من قائمة بصلاحيات مختلفة، وتكفي واحدة منها.
 */
export function closedTo(me: Me["user"], pathname: string) {
  const [first, ...others] = EVERY_SCREEN.filter(({ href }) => href === pathname);
  return first && permitted(me, [first, ...others]).length === 0 ? first : undefined;
}

const isUnder = (pathname: string, href: string): boolean =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
export const isInSection = (pathname: string, { href, tabs = [], covers = [] }: Section): boolean =>
  [href, ...tabs.map((tab) => tab.href), ...covers].some((path) => isUnder(pathname, path));

/** الأطول أولاً: «ينتظرون اتصالنا» تحت مسار «التجار» وليست منها */
export const screenAt = (pathname: string, screens: readonly Tab[]): Tab | undefined =>
  screens
    .filter(({ href }) => isUnder(pathname, href))
    .sort((a, b) => b.href.length - a.href.length)[0];
