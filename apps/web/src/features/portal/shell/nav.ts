import type { MemberPower } from "@dahab/shared";
import { memberCan } from "@dahab/shared";
import {
  House,
  LifeBuoy,
  type LucideIcon,
  Package,
  PackageOpen,
  Plug,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import type { MemberNow } from "../queries";

export interface PortalSection {
  href: string;
  label: string;
  /** تحت الإبهام في الهاتف، حيث لا يتسع الاسم كاملاً */
  short?: string;
  icon: LucideIcon;
  /** تكفي واحدة منها. بلا شيء: لكل من دخل */
  needsAny?: readonly MemberPower[];
}

/** بترتيب يوم التاجر: يجهّز، يسلّم المندوب، يتابع، ثم يقبض */
const SECTIONS: readonly PortalSection[] = [
  { href: "/", label: "الرئيسية", icon: House },
  { href: "/orders", label: "الطلبات", icon: Package, needsAny: ["shipments.read"] },
  { href: "/handover", label: "للمندوب", icon: Truck, needsAny: ["shipments.handover"] },
  { href: "/money", label: "المال", icon: Wallet, needsAny: ["money.use"] },
  { href: "/returns", label: "الراجع", icon: PackageOpen, needsAny: ["shipments.read"] },
  { href: "/team", label: "الفريق", icon: Users, needsAny: ["team.manage"] },
  { href: "/link", label: "الربط", icon: Plug, needsAny: ["account.own"] },
  {
    href: "/help",
    label: "المساعدة",
    icon: LifeBuoy,
    needsAny: ["tickets.open", "claims.open", "money.use"],
  },
];

export const NEW_ORDER = "/orders/new";

const isFor = (me: MemberNow, { needsAny }: PortalSection): boolean =>
  !needsAny || needsAny.some((power) => memberCan(me, power));

export const sectionsFor = (me: MemberNow): readonly PortalSection[] =>
  SECTIONS.filter((section) => isFor(me, section));

/** المتوقف تكمل طلباته الجارية، ولا تُقبل منه جديدة */
export const mayAddOrders = (me: MemberNow): boolean =>
  memberCan(me, "shipments.create") && me.isMerchantActive;

const covers = ({ href }: PortalSection, pathname: string): boolean =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

export const sectionAt = (
  sections: readonly PortalSection[],
  pathname: string,
): PortalSection | undefined => sections.find((section) => covers(section, pathname));

/** الشاشة المكتوبة في الرابط، إذا لم تكن من عمله */
export const closedAt = (me: MemberNow, pathname: string): PortalSection | undefined => {
  const section = sectionAt(SECTIONS, pathname);
  return section && !isFor(me, section) ? section : undefined;
};
