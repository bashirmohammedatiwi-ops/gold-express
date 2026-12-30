/** شاشات كل قسم. شاشة جديدة تعني سطراً هنا */
import {
  type Permission,
  REPORT_GROUPS,
  REPORTS,
  type ReportGroup,
  type ReportName,
} from "@dahab/shared";
import {
  ArrowRightLeft,
  Banknote,
  CalendarCog,
  CalendarDays,
  ChartColumn,
  CirclePause,
  Copy,
  FolderDown,
  Gauge,
  History,
  Hourglass,
  type LucideIcon,
  MapPin,
  MessageCircleQuestionMark,
  MessageSquareText,
  PackageCheck,
  PackageOpen,
  PackagePlus,
  PhoneCall,
  Scale,
  ShieldCheck,
  Table2,
  TicketPercent,
  ToggleRight,
  TrendingUp,
  Truck,
  UserRoundCheck,
  Waypoints,
} from "lucide-react";

/** شاشات القسم الواحد. file اسم ملف التنزيل حيث تضعه شاشة القسم لا الشاشة نفسها */
export interface Tab {
  href: string;
  label: string;
  needsAny: readonly Permission[];
  file?: string;
  /** على الشركة كلها، فلا يراها من نطاقه أضيق */
  isCompanyWide?: true;
  /** في صفحة القسم التي تعرض شاشاته بطاقات */
  about?: string;
  icon?: LucideIcon;
  /** اسم مجموعتها في قسم شاشاته كثيرة. المجموعة الواحدة متجاورة */
  part?: string;
  /** قسم اختياري، تظهر شاشته ما دام يعمل */
  module?: string;
}

export const SEES_CASH: readonly Permission[] = ["cash.receive", "cash.approve", "money.read"];
export const SEES_PAYOUTS: readonly Permission[] = [
  "payouts.prepare",
  "payouts.approve",
  "payouts.approve_large",
  "money.read",
];
export const MOVES_BRANCHES: readonly Permission[] = [
  "openings.prepare",
  "openings.sign",
  "openings.check",
  "openings.approve",
];
export const BRANCH_TABS: readonly Tab[] = [
  { href: "/branches", label: "الفروع", needsAny: ["branches.read"] },
  { href: "/branches/routes", label: "مسارات الفروع", needsAny: ["branches.read"] },
  { href: "/couriers", label: "المندوبون", needsAny: ["branches.read"] },
  {
    href: "/carriers",
    label: "شركات التوصيل",
    needsAny: ["partners.write", "money.read", "cash.receive"],
    module: "carriers",
  },
];
/** شاشات المال ثلاث مجموعات: عمل كل يوم، ثم ما للتجار، ثم ما يُراجع ولا يُنفَّذ */
const DAILY = "كل يوم";
const MERCHANTS = "التجار";
const REVIEW = "المراجعة";
const DAILY_BOX_TABS: readonly Tab[] = [
  { href: "/remit", label: "التوريد", needsAny: SEES_CASH, part: DAILY },
  { href: "/box", label: "جرد الصندوق", needsAny: SEES_CASH, part: DAILY },
  { href: "/expenses", label: "المصروفات", needsAny: SEES_CASH, part: DAILY },
  { href: "/branch-days", label: "إنهاء يوم الفرع", needsAny: SEES_CASH, part: DAILY },
];
const REVIEW_BOX_TABS: readonly Tab[] = [
  {
    href: "/box/statement",
    label: "كشف الصندوق",
    needsAny: ["cash.receive", "money.read"],
    part: REVIEW,
  },
  { href: "/old-balances", label: "الرصيد القديم", needsAny: MOVES_BRANCHES, part: REVIEW },
];
/** ما يفعله المحاسب بصندوقه غير المندوبين والتجار */
export const BOX_TABS: readonly Tab[] = [...DAILY_BOX_TABS, ...REVIEW_BOX_TABS];
export const MONEY_TABS: readonly Tab[] = [
  {
    href: "/cash",
    label: "حسابات المندوبين",
    needsAny: ["cash.receive", "couriers.supervise", "money.read"],
    part: DAILY,
  },
  ...DAILY_BOX_TABS,
  { href: "/payouts", label: "حسابات التاجر", needsAny: SEES_PAYOUTS, part: MERCHANTS },
  {
    href: "/early-pay",
    label: "الدفع عند التسليم",
    needsAny: ["early_pay.decide"],
    part: MERCHANTS,
  },
  { href: "/advances", label: "سلف التجار", needsAny: ["advances.decide"], part: MERCHANTS },
  { href: "/money", label: "أين النقد", needsAny: ["money.read"], part: REVIEW },
  ...REVIEW_BOX_TABS,
  {
    href: "/ledger-checks",
    label: "الفحص الليلي",
    needsAny: ["money.read"],
    isCompanyWide: true,
    part: REVIEW,
  },
  {
    href: "/official-fees",
    label: "الرسوم الرسمية",
    needsAny: ["money.read", "cash.receive"],
    isCompanyWide: true,
    part: REVIEW,
  },
];
export const TEAM_TABS: readonly Tab[] = [
  { href: "/users", label: "الموظفون", needsAny: ["users.read"] },
  { href: "/users/covers", label: "التغطية المؤقتة", needsAny: ["users.read"] },
  { href: "/users/shared-phones", label: "أرقام عند التجار", needsAny: ["system.manage"] },
];
const SEES_PICKUPS: readonly Permission[] = [
  "shipments.store",
  "couriers.supervise",
  "branches.read",
];
export const SEES_SCANS: readonly Permission[] = [
  "branches.read",
  "shipments.store",
  "couriers.witness",
];
export const SEES_MANIFESTS: readonly Permission[] = [...SEES_PICKUPS, "couriers.witness"];
export const DISPATCH_TABS: readonly Tab[] = [
  { href: "/dispatch", label: "التوزيع", needsAny: ["couriers.supervise"] },
  { href: "/couriers", label: "المندوبون", needsAny: ["branches.read"] },
  {
    href: "/dispatch/areas",
    label: "توزيع المندوبين على المناطق",
    needsAny: ["couriers.supervise"],
  },
];
export const STORE_TABS: readonly Tab[] = [
  { href: "/store", label: "عمل المخزن", needsAny: ["branches.read", "shipments.store"] },
  { href: "/manifests", label: "منفيست التوصيل", needsAny: SEES_MANIFESTS },
  { href: "/pickups", label: "طلبات الاستلام", needsAny: SEES_PICKUPS },
  { href: "/handovers", label: "العد مع التجار", needsAny: SEES_PICKUPS },
  { href: "/returns", label: "الراجع", needsAny: ["branches.read", "shipments.store"] },
  {
    href: "/carriers",
    label: "شركات التوصيل",
    needsAny: ["shipments.store"],
    module: "carriers",
  },
  { href: "/trips", label: "الرحلات", needsAny: ["shipments.read"] },
  { href: "/bags", label: "الأكياس", needsAny: ["shipments.read"] },
  { href: "/scans", label: "سجل فحص الباركود", needsAny: SEES_SCANS },
  { href: "/stations", label: "المحطات", needsAny: ["branches.read"] },
];
/** الإدارة تفتح شركات التوصيل من الفروع */
const isTrips = ({ href }: Tab): boolean => href === "/trips";
/** الإدارة ترى ما بين الفروع أولاً، وعمل كل مخزن بعده */
export const OPERATION_TABS: readonly Tab[] = [
  ...STORE_TABS.filter(isTrips),
  ...STORE_TABS.filter((tab) => !isTrips(tab) && tab.href !== "/carriers"),
];
export const CHANGE_TAB: Tab = {
  href: "/changes",
  label: "طلبات التغيير",
  needsAny: ["shipments.follow_up", "shipments.store", "audit.read"],
};
const MESSAGES_TAB: Tab = {
  href: "/messages",
  label: "سجل الرسائل",
  needsAny: ["tickets.work", "messages.manage", "audit.read"],
};
/** عند الإدارة قسمان، وفي الفرع قسم واحد اسمه «المشاكل» */
export const FOLLOW_TABS: readonly Tab[] = [
  { href: "/follow-ups", label: "مهام المتابعة", needsAny: ["shipments.follow_up"] },
  { href: "/tickets", label: "تذاكر الدعم", needsAny: ["tickets.work", "audit.read"] },
  CHANGE_TAB,
  MESSAGES_TAB,
];
/** من عمله المتابعة وحدها: مهمة بعد مهمة، والقائمة لمن يريد غير التالية */
export const FOLLOW_WORK_TABS: readonly Tab[] = [
  { href: "/follow-ups/task", label: "المهمة الآن", needsAny: ["shipments.follow_up"] },
  { href: "/follow-ups", label: "مهام المتابعة", needsAny: ["shipments.follow_up"] },
];
export const SUPPORT_WORK_TABS: readonly Tab[] = [
  { href: "/support", label: "الدعم الآن", needsAny: ["tickets.work"] },
  { href: "/tickets", label: "تذاكر الدعم", needsAny: ["tickets.work"] },
  MESSAGES_TAB,
];
export const CASE_TABS: readonly Tab[] = [
  { href: "/cases", label: "القضايا", needsAny: ["shipments.read"] },
  {
    href: "/compensations",
    label: "التعويضات",
    needsAny: ["compensations.propose", "compensations.approve", "money.read"],
  },
  {
    href: "/company-goods",
    label: "بضاعة الشركة",
    needsAny: [
      "compensations.propose",
      "compensations.approve",
      "shipments.store",
      "cash.receive",
      "money.read",
    ],
  },
  {
    href: "/charges",
    label: "خصم على موظف",
    needsAny: ["differences.decide", "cash.receive", "money.read"],
  },
];
export const SHIPMENT_TABS: readonly Tab[] = [
  { href: "/shipments", label: "جميع الطلبات", needsAny: ["shipments.read"] },
  { href: "/shipments/entry", label: "إدخال الطلبات", needsAny: ["shipments.write"] },
  { href: "/shipments/files", label: "إدخال أكسل", needsAny: ["shipments.write"] },
];
export const MERCHANT_TABS: readonly Tab[] = [
  { href: "/merchants", label: "التجار", needsAny: ["merchants.read"] },
  { href: "/merchants/places", label: "أماكن الاستلام", needsAny: ["merchants.read"] },
  { href: "/agreements", label: "الأسعار المتفق عليها", needsAny: ["prices.read"] },
  { href: "/merchants/approvals", label: "تجار ينتظرون اتصالنا", needsAny: ["merchants.write"] },
  { href: "/announcements", label: "إعلانات للتجار", needsAny: ["messages.manage"] },
];
const REPORT_ICONS: Record<ReportName, LucideIcon> = {
  map: Waypoints,
  stages: Table2,
  daily: CalendarDays,
  profits: TrendingUp,
  transport: Truck,
  position: Scale,
  settlements: ArrowRightLeft,
  stuck: Hourglass,
  outcomes: PackageCheck,
  entered: PackagePlus,
  repeated: Copy,
  couriers: Gauge,
  pickups: PackageOpen,
  staff: UserRoundCheck,
  calls: PhoneCall,
  merchants: CirclePause,
};
/** كل تقرير باسمه وصلاحيته من REPORTS في المشترك، وبترتيب الأسئلة */
export interface ReportTab extends Tab {
  group: ReportGroup;
}
export const REPORT_TABS: readonly ReportTab[] = (Object.keys(REPORT_GROUPS) as ReportGroup[])
  .flatMap((group) =>
    (Object.keys(REPORTS) as ReportName[]).filter((name) => REPORTS[name].group === group),
  )
  .map((name) => {
    const { permissions, ...report } = REPORTS[name];
    return {
      ...report,
      href: `/reports/${name}`,
      icon: REPORT_ICONS[name],
      needsAny: permissions,
    };
  });
/** الشاشات بمجموعاتها. اسم المجموعة null حين لا مجموعات، أو لا يرى صاحب الحساب إلا واحدة */
export function partsOf(screens: readonly Tab[]): [name: string | null, screens: Tab[]][] {
  const names = [...new Set(screens.map(({ part }) => part))];
  if (names.length < 2) return [[null, [...screens]]];
  return names.map((name) => [name ?? null, screens.filter(({ part }) => part === name)]);
}
/** تُفتح من شاشة أخرى أو من الحساب، ويجدها في الفهرس من يعرف اسمها */
export const OFF_MENU_TABS: readonly Tab[] = [
  { href: "/shipments/new", label: "شحنة جديدة", needsAny: ["shipments.write"] },
  { href: "/agreements/new", label: "سعر متفق عليه جديد", needsAny: ["agreements.propose"] },
  { href: "/announcements/new", label: "إعلان جديد للتجار", needsAny: ["messages.manage"] },
  { href: "/branches/new", label: "فرع جديد", needsAny: ["branches.write"] },
  {
    href: "/carriers/new",
    label: "شركة توصيل جديدة",
    needsAny: ["partners.write"],
    isCompanyWide: true,
    module: "carriers",
  },
  { href: "/files", label: "ملفاتي", needsAny: ["dashboard.use"] },
  { href: "/account", label: "حسابي", needsAny: ["dashboard.use"] },
];
export const SETTINGS_TABS: readonly Tab[] = [
  {
    href: "/settings/prices",
    label: "الأسعار",
    about: "السعر العام وقوائم الأسعار",
    icon: Banknote,
    needsAny: ["prices.read"],
    file: "prices",
  },
  {
    href: "/settings/price-floors",
    label: "أقل سعر مسموح",
    about: "ما دونه للإدارة وحدها",
    icon: TicketPercent,
    needsAny: ["prices.read"],
    file: "price-floors",
  },
  {
    href: "/settings/areas",
    label: "المناطق",
    about: "كل منطقة، ومن يوصل إليها",
    icon: MapPin,
    needsAny: ["branches.read"],
    file: "areas",
  },
  {
    href: "/settings/work-rules",
    label: "أرقام العمل والعطل",
    about: "المهل والحدود وأيام العطل",
    icon: CalendarCog,
    needsAny: ["branches.read"],
    file: "work-rules",
  },
  {
    href: "/settings/reasons",
    label: "أسباب عدم التسليم والتأجيل",
    about: "ما يختاره المندوب، وما يحدث بعده",
    icon: MessageCircleQuestionMark,
    needsAny: ["branches.read"],
    file: "reasons",
  },
  {
    href: "/settings/messages",
    label: "رسائل الزبائن",
    about: "ماذا يصل هاتف الزبون ومتى",
    icon: MessageSquareText,
    needsAny: ["messages.manage"],
    isCompanyWide: true,
    file: "message-templates",
  },
  {
    href: "/settings/performance",
    label: "قياس أداء الفروع",
    about: "للمقارنة الداخلية فقط",
    icon: ChartColumn,
    needsAny: ["prices.read"],
    file: "fee-shares",
  },
  {
    href: "/settings/openings",
    label: "نقل الفروع",
    about: "من النظام القديم",
    icon: ArrowRightLeft,
    needsAny: MOVES_BRANCHES,
    isCompanyWide: true,
  },
  {
    href: "/settings/modules",
    label: "الأقسام الاختيارية",
    about: "ما يعمل منها وما هو مطفأ",
    icon: ToggleRight,
    needsAny: ["system.manage"],
    isCompanyWide: true,
  },
  {
    href: "/settings/roles",
    label: "الأدوار والصلاحيات",
    about: "من يفعل ماذا",
    icon: ShieldCheck,
    needsAny: ["users.read"],
    file: "roles",
  },
  {
    href: "/settings/audit",
    label: "سجل التغييرات",
    about: "من غيّر ماذا ومتى",
    icon: History,
    needsAny: ["audit.read"],
    file: "audit",
  },
  {
    href: "/settings/downloads",
    label: "سجل التنزيلات",
    about: "من نزّل ماذا",
    icon: FolderDown,
    needsAny: ["audit.read"],
    file: "downloads",
  },
];
