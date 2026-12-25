import { can, type Me, type Permission } from "@dahab/shared";
import {
  Building2,
  Handshake,
  House,
  type LucideIcon,
  Package,
  ScanBarcode,
  SlidersHorizontal,
  Store,
  Users,
} from "lucide-react";

interface Section {
  href: string;
  label: string;
  icon: LucideIcon;
  /** تكفي واحدة منها ليظهر القسم */
  needsAny: readonly Permission[];
  /** لمن نطاقه أوسع من فرع واحد */
  aboveBranch?: boolean;
}

/**
 * الأقسام المبنية فقط، بترتيب التصميم. قسم جديد يعني سطراً هنا.
 * هذا للترتيب لا للحماية: المنع الحقيقي في السيرفر.
 */
const SECTIONS: readonly Section[] = [
  { href: "/", label: "الرئيسية", icon: House, needsAny: ["dashboard.use"] },
  {
    href: "/branches",
    label: "الفروع",
    icon: Building2,
    needsAny: ["branches.read"],
    aboveBranch: true,
  },
  { href: "/shipments", label: "الشحنات", icon: Package, needsAny: ["shipments.read"] },
  {
    href: "/operations",
    label: "العمليات",
    icon: ScanBarcode,
    needsAny: ["shipments.store", "stations.write", "audit.read"],
  },
  { href: "/merchants", label: "التجار", icon: Store, needsAny: ["merchants.read"] },
  {
    href: "/agreements",
    label: "الأسعار المتفق عليها",
    icon: Handshake,
    needsAny: ["prices.read"],
  },
  { href: "/users", label: "الفريق", icon: Users, needsAny: ["users.read"] },
  {
    href: "/settings",
    label: "الإعدادات",
    icon: SlidersHorizontal,
    needsAny: ["prices.read", "users.read", "audit.read"],
  },
];

export const sectionsOf = (me: Me["user"]): Section[] =>
  SECTIONS.filter(
    ({ needsAny, aboveBranch }) =>
      needsAny.some((permission) => can(me, permission)) && (!aboveBranch || me.scope !== "branch"),
  );

export const isInSection = (pathname: string, href: string): boolean =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

/** تبويبات الإعدادات */
export const SETTINGS_TABS: readonly { href: string; label: string; needs: Permission }[] = [
  { href: "/settings/prices", label: "الأسعار", needs: "prices.read" },
  { href: "/settings/price-floors", label: "أقل سعر مسموح", needs: "prices.read" },
  { href: "/settings/areas", label: "المناطق", needs: "branches.read" },
  { href: "/settings/performance", label: "قياس أداء الفروع", needs: "prices.read" },
  { href: "/settings/roles", label: "الأدوار", needs: "users.read" },
  { href: "/settings/audit", label: "سجل التغييرات", needs: "audit.read" },
];
