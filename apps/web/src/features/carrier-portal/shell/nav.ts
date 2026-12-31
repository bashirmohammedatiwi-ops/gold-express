import type { CarrierMe } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  FileDiff,
  House,
  type LucideIcon,
  Package,
  PackageCheck,
  PackageOpen,
  Users,
  Wallet,
} from "lucide-react";
import { portalHomeQuery } from "../queries";

export interface CarrierSection {
  href: string;
  label: string;
  /** تحت الإبهام في الهاتف */
  short?: string;
  icon: LucideIcon;
  /** الحساب ومن يدخل: للمدير وحده */
  forManager?: boolean;
}

/** يومهم بترتيبه: يستلمون، يوصلون، ثم يحاسبون */
const SECTIONS: readonly CarrierSection[] = [
  { href: "/", label: "الرئيسية", icon: House },
  { href: "/receive", label: "تأكيد الاستلام", short: "الاستلام", icon: PackageCheck },
  { href: "/shipments", label: "الشحنات", icon: Package },
  { href: "/returns", label: "الراجع", icon: PackageOpen },
  { href: "/account", label: "الحساب", icon: Wallet, forManager: true },
  { href: "/reconciliation", label: "المطابقة", icon: FileDiff, forManager: true },
  { href: "/users", label: "المستخدمون", icon: Users, forManager: true },
];
type Worker = Pick<CarrierMe, "job">;
const isFor = ({ job }: Worker, { forManager }: CarrierSection) => !forManager || job === "manager";

export const sectionsFor = (me: Worker): CarrierSection[] =>
  SECTIONS.filter((section) => isFor(me, section));

/** ما يتسع له أسفل الهاتف، وبعده «المزيد» */
const TABS = 4;
export const tabsFor = (me: Worker): CarrierSection[] => sectionsFor(me).slice(0, TABS);

export const sectionAt = (
  sections: readonly CarrierSection[],
  pathname: string,
): CarrierSection | undefined =>
  sections.find(
    ({ href }) => pathname === href || (href !== "/" && pathname.startsWith(`${href}/`)),
  );

/** الشاشة المكتوبة في الرابط، إذا كانت لغيره */
export const closedAt = (me: Worker, pathname: string): CarrierSection | undefined => {
  const section = sectionAt(SECTIONS, pathname);
  return section && !isFor(me, section) ? section : undefined;
};

/** العدد الذهبي بجانب القسم: ما عليهم هم */
export function useWaiting(): Partial<Record<string, number>> {
  const home = useQuery(portalHomeQuery).data;
  return home
    ? {
        "/receive": home.counts.waiting,
        "/returns": home.counts.to_return,
        "/reconciliation": home.asked,
      }
    : {};
}
