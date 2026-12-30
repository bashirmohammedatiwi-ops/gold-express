import type { MemberPower } from "@dahab/shared";
import { memberCan } from "@dahab/shared";
import {
  Bell,
  ChartColumn,
  Contact,
  Handshake,
  House,
  LifeBuoy,
  type LucideIcon,
  Package,
  PackageOpen,
  Plug,
  Shirt,
  Tags,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { MEMBER_FIRST_DAY } from "@/features/help/first-day";
import type { MemberNow } from "../queries";

export interface PortalSection {
  href: string;
  label: string;
  /** تحت الإبهام في الهاتف، حيث لا يتسع الاسم كاملاً */
  short?: string;
  icon: LucideIcon;
  /** تكفي واحدة منها. بلا شيء: لكل من دخل */
  needsAny?: readonly MemberPower[];
  /** لحساب الشريك وحده */
  partnerOnly?: true;
}

/** يومه بترتيبه: يجهّز، يسلّم المندوب، يتابع، ثم يقبض */
const DAY: readonly PortalSection[] = [
  { href: "/", label: "الرئيسية", icon: House },
  // للشريك تجاره قبل طلباته هو، فمنهم يعيش
  { href: "/partner", label: "التجار", icon: Handshake, partnerOnly: true },
  { href: "/orders", label: "الطلبات", icon: Package, needsAny: ["shipments.read"] },
  { href: "/handover", label: "للمندوب", icon: Truck, needsAny: ["shipments.handover"] },
  { href: "/money", label: "المال", icon: Wallet, needsAny: ["money.use"] },
  { href: "/returns", label: "الراجع", icon: PackageOpen, needsAny: ["shipments.read"] },
  { href: "/notices", label: "التنبيهات", icon: Bell },
];
/** ما يعرفه عن عمله */
const BUSINESS: readonly PortalSection[] = [
  { href: "/customers", label: "الزبائن", icon: Contact, needsAny: ["shipments.read"] },
  { href: "/goods", label: "البضاعة", icon: Shirt, needsAny: ["shipments.create"] },
  {
    href: "/prices",
    label: "أسعار التوصيل",
    short: "الأسعار",
    icon: Tags,
    needsAny: ["fee.read"],
  },
  { href: "/report", label: "التقرير", icon: ChartColumn, needsAny: ["shipments.read"] },
];
/** ما يُجهَّز مرة، ومن يسأله إذا احتاج */
const SETUP: readonly PortalSection[] = [
  { href: "/team", label: "الفريق", icon: Users, needsAny: ["team.manage"] },
  { href: "/link", label: "الربط", icon: Plug, needsAny: ["account.own"] },
  {
    href: "/help",
    label: "المساعدة",
    icon: LifeBuoy,
    needsAny: ["tickets.open", "claims.open", "money.use"],
  },
];
/** بينها خط في القائمة */
const GROUPS = [DAY, BUSINESS, SETUP];
const SECTIONS = GROUPS.flat();

export const NEW_ORDER = "/orders/new";

const isFor = (me: MemberNow, { needsAny, partnerOnly }: PortalSection): boolean =>
  (!partnerOnly || me.isPartner) && (!needsAny || needsAny.some((power) => memberCan(me, power)));

export const sectionsFor = (me: MemberNow): readonly PortalSection[] =>
  SECTIONS.filter((section) => isFor(me, section));

/** ما يتسع له أسفل الهاتف مع «طلب جديد» و«المزيد» */
const TABS = 4;
export const tabsFor = (me: MemberNow): readonly PortalSection[] =>
  sectionsFor(me).slice(0, mayAddOrders(me) ? TABS - 1 : TABS);

/** من لا شيء له في مجموعة لا تظهر له */
export const groupsFor = (me: MemberNow): PortalSection[][] =>
  GROUPS.map((group) => group.filter((section) => isFor(me, section))).filter(
    ({ length }) => length > 0,
  );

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

/** لا تعرض كتابة طلب أو رفع ملف لمتجر متوقف، ولو بقيت طلباته السابقة للقراءة. */
export function memberFirstDay(me: MemberNow) {
  const steps = MEMBER_FIRST_DAY[me.isPartner && me.job === "owner" ? "partner" : me.job];
  return steps.filter(({ href }) => {
    if (!href) return true;
    if (href === NEW_ORDER || href === "/uploads") return mayAddOrders(me);
    return !closedAt(me, href);
  });
}
