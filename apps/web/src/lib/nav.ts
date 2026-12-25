import { can, type Me, type Permission } from "@dahab/shared";
import {
  Building2,
  House,
  type LucideIcon,
  Package,
  Route,
  ScanBarcode,
  SlidersHorizontal,
  Store,
  TriangleAlert,
  UserCheck,
  Users,
} from "lucide-react";

export interface Section {
  href: string;
  label: string;
  icon: LucideIcon;
  /** تكفي واحدة منها ليظهر القسم */
  needsAny: readonly Permission[];
  /** شاشات أخرى داخل القسم نفسه */
  covers?: readonly string[];
}

const IN_STORE = ["/store", "/trips", "/bags", "/scans", "/stations"];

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

/**
 * ثلاث قوائم بترتيب التصميم، وفيها الأقسام المبنية فقط. قسم جديد يعني سطراً هنا.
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
  { href: "/cases", label: "القضايا", icon: TriangleAlert, needsAny: ["shipments.read"] },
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
  { href: "/cases", label: "المشاكل", icon: TriangleAlert, needsAny: ["shipments.read"] },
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
    covers: IN_STORE,
  },
  { ...closing, covers: ["/couriers"] },
  shipments,
];

/** موظف المخزن: يمسح ويشهد، ولا يدير الفرع. أول شاشته قائمة عمله */
export const worksInStore = (me: Me["user"]): boolean =>
  me.scope === "branch" && can(me, "shipments.store") && !can(me, "couriers.supervise");

const permitted = <T extends { needsAny: readonly Permission[] }>(
  me: Me["user"],
  all: readonly T[],
) => all.filter(({ needsAny }) => needsAny.some((permission) => can(me, permission)));

export const sectionsOf = (me: Me["user"]): Section[] =>
  permitted(me, worksInStore(me) ? STORE : me.scope === "branch" ? BRANCH : COMPANY);

const isUnder = (pathname: string, href: string): boolean =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
export const isInSection = (pathname: string, { href, covers = [] }: Section): boolean =>
  [href, ...covers].some((path) => isUnder(pathname, path));

/** شاشات القسم الواحد. file اسم ملف التنزيل حيث تضعه شاشة القسم لا الشاشة نفسها */
export interface Tab {
  href: string;
  label: string;
  needsAny: readonly Permission[];
  file?: string;
}
export const tabsOf = (me: Me["user"], tabs: readonly Tab[]): Tab[] => permitted(me, tabs);

export const STORE_TABS: readonly Tab[] = [
  { href: "/store", label: "عمل المخزن", needsAny: ["branches.read"] },
  { href: "/trips", label: "الرحلات", needsAny: ["shipments.read"] },
  { href: "/bags", label: "الأكياس", needsAny: ["shipments.read"] },
  { href: "/scans", label: "سجل المسح", needsAny: ["branches.read"] },
  { href: "/stations", label: "المحطات", needsAny: ["branches.read"] },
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
];
