import { simplify } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { helpAt } from "@/features/help/screens";
import { offMenuOf } from "./nav";
import type { Tab } from "./nav-tabs";
import { modulesQuery, useMe } from "./queries";
import { useSections } from "./use-sections";

/** شاشة في الفهرس: اسمها وقسمها وأول سطر من شرحها */
export interface Screen {
  href: string;
  label: string;
  section: string;
  icon?: Tab["icon"];
  about?: string | undefined;
  /** الأسماء الأخرى التي تُبحث بها */
  words: string;
}

/** التشكيل لا يكتبه أحد، والكلمة تُكتب بأكثر من شكل */
const plain = (text: string): string => simplify(text.replaceAll(/[ً-ْ]/g, "")).toLowerCase();

/** تُبحث الشاشة أيضاً بالأسماء التي اعتاد عليها موظفو الفروع. */
const aliases: Record<string, string> = {
  "/shipments": "الشحنات شحناتي إدارة الطلبات",
  "/shipments/entry": "إدخال البيانات إدخال متتابع",
  "/shipments/files": "إدخال البيانات شحنات من ملف اكسل إكسل Excel CSV",
  "/cash": "استلام نقد المندوبين حسابات مندوب التوصيل محاسبة المندوب",
  "/payouts": "دفع التجار حسابات التجار",
  "/box/statement": "حسابات المحاسب الصناديق المالية",
  "/remit": "تحويلات بين الصناديق التوريد",
  "/dispatch": "الأسطول التوزيع",
  "/dispatch/areas": "من يأخذ المناطق",
  "/store": "العمليات المخزن",
  "/manifests": "المنفيستات منفيست كشوف التوزيع",
  "/scans": "سجل المسح لوغ فحص الباركود الشحنات الممسوحة",
  "/reports/entered": "الشحنات المدخلة المدخلات",
  "/reports/outcomes": "الواصلة والراجعة الناجح والراجع",
  "/reports/merchants": "التجار المتوقفون خمول التجار",
  "/reports/couriers": "تقرير المندوبين معدل ساعات التوصيل",
  "/settings/reasons": "أسباب الإرجاع والتأجيل أسباب الارجاع اسباب الراجع",
  "/users": "موظفو الفرع",
  "/settings/roles": "مراتب مستخدمي النظام الصلاحيات",
};

/** كل شاشة تحق لصاحب الحساب، بترتيب قائمته. ما ليس له لا يُذكر */
export function useScreens(): Screen[] {
  const me = useMe();
  const modules = useQuery(modulesQuery).data ?? [];
  const isOn = ({ module }: Tab) =>
    !module || modules.some(({ name, isOn: runs }) => name === module && runs);
  const inMenu = useSections().flatMap((section) => [
    ...(section.screens.length === 0 || section.hasCards ? [{ ...section, section: "" }] : []),
    ...section.screens.map((screen) => ({
      ...screen,
      icon: screen.icon ?? section.icon,
      section: section.label,
    })),
  ]);
  const offMenu = offMenuOf(me).map((screen) => ({ ...screen, section: "" }));
  // شاشة في قسمين تُذكر مرة، في أولهما
  const once = new Map<string, Screen>();
  for (const { href, label, section, icon } of [...inMenu, ...offMenu.filter(isOn)]) {
    if (once.has(href)) continue;
    const help = helpAt(href);
    const words = plain([label, section, aliases[href], help?.also].join(" "));
    once.set(href, {
      href,
      label,
      icon,
      section: section === label ? "" : section,
      about: help?.lines[0],
      words,
    });
  }
  return [...once.values()];
}

/** كل كلمة كُتبت تظهر في اسم الشاشة أو أسمائها الأخرى، ومن اسمها نفسه أولاً، ثم من شرحها */
export function findScreens(screens: Screen[], text: string): Screen[] {
  const typed = plain(text).split(/\s+/).filter(Boolean);
  const has = (where: string) => typed.every((word) => where.includes(word));
  const rank = ({ label, words, about = "" }: Screen) =>
    has(plain(label)) ? 0 : has(words) ? 1 : has(plain(about)) ? 2 : undefined;
  return screens
    .map((screen) => ({ screen, at: rank(screen) }))
    .filter(({ at }) => at !== undefined)
    .toSorted((a, b) => (a.at ?? 0) - (b.at ?? 0))
    .map(({ screen }) => screen);
}
