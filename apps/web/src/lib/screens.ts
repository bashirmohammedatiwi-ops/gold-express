import { simplify } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { summaryAt } from "@/features/help/summary";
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
const plain = (text: string): string =>
  simplify(text.replace(/[ـً-ٰٟ]/g, ""))
    .replaceAll("ؤ", "و")
    .replace(/[ئی]/g, "ي")
    .replaceAll("ک", "ك")
    .toLowerCase();

/** تُبحث الشاشة أيضاً بالأسماء التي اعتاد عليها موظفو الفروع. */
const aliases: Record<string, string> = {
  "/shipments": "الشحنات شحناتي إدارة الطلبات",
  "/shipments/entry": "إدخال البيانات إدخال متتابع كتابة وصولات كاتب وصولات مدخل بيانات",
  "/shipments/files": "إدخال البيانات شحنات من ملف اكسل إكسل Excel CSV رفع جدول الطلبات",
  "/cash":
    "استلام نقد المندوبين حسابات مندوب التوصيل محاسبة المندوب تصفية ذمة المندوب تسديد فلوس المندوبين",
  "/payouts": "دفع التجار حسابات التجار تسوية مستحقات التاجر صرف فلوس التاجر",
  "/box/statement": "حسابات المحاسب الصناديق المالية",
  "/remit": "تحويلات بين الصناديق التوريد",
  "/dispatch": "الأسطول التوزيع",
  "/dispatch/areas": "من يأخذ المناطق تقسيم المناطق خطوط المناديب",
  "/store": "العمليات المخزن أمين المخزن المخزنجي استلام الطرود",
  "/manifests": "المنفيستات منفيست كشوف التوزيع",
  "/scans": "سجل المسح لوغ فحص الباركود الشحنات الممسوحة",
  "/reports/entered": "الشحنات المدخلة المدخلات",
  "/reports/outcomes": "الواصلة والراجعة الناجح والراجع",
  "/reports/merchants": "التجار المتوقفون خمول التجار",
  "/reports/couriers": "تقرير المندوبين معدل ساعات التوصيل",
  "/settings/reasons": "أسباب الإرجاع والتأجيل أسباب الارجاع اسباب الراجع",
  "/users/covers": "تغطية موظف تنسيب مؤقت بديل موظف خفارة مناوب",
  "/returns": "رواجع التجار المرتجعات الراجعات تسليم الراجع",
  "/pickups": "مندوب الاستلام سحب طلبات من التجار بيك اب",
  "/trips": "نقل بين الفروع تحميل السيارات خط النقل",
  "/branch-days": "سد اليومية قفل يوم الفرع إقفال حسابات اليوم",
  "/reports/stuck": "طلبات متلكئة شحنات راكدة متعطلة بلا حركة",
  "/reports/staff": "إنتاجية الموظفين أداء الكادر",
  "/follow-ups": "موظف المتابعة اتصالات الزبائن متابعة الطلبات",
  "/carriers": "ناقل خارجي توصيل طرف ثالث",
  "/users": "موظفو الفرع حسابات الموظفين اليوزرات المستخدمين",
  "/settings/roles":
    "مراتب مستخدمي النظام الصلاحيات صلاحيات الموظفين تخويل المستخدمين سماحيات الأدوار",
};

/** كل شاشة تحق لصاحب الحساب، بترتيب قائمته. ما ليس له لا يُذكر */
export function useScreens(): Screen[] {
  const me = useMe();
  const modules = useQuery(modulesQuery).data;
  const sections = useSections();
  return useMemo(() => {
    const isOn = ({ module }: Tab) =>
      !module || modules?.some(({ name, isOn: runs }) => name === module && runs);
    const inMenu = sections.flatMap((section) => [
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
      const help = summaryAt(href);
      const words = plain([label, section, aliases[href], help?.also].join(" "));
      once.set(href, {
        href,
        label,
        icon,
        section: section === label ? "" : section,
        about: help?.about,
        words,
      });
    }
    return [...once.values()];
  }, [me, modules, sections]);
}

// لا نحتفظ بقائمة أو نتيجة بحث بين المستخدمين. لا يُفهرس إلا ما وصل من قائمته المسموحة.
type Terms = { name: string; about: string; combined: string };
const terms = new WeakMap<Screen, Terms>();
function termsFor(screen: Screen) {
  const existing = terms.get(screen);
  if (existing) return existing;
  const name = plain(screen.label);
  const about = plain(screen.about ?? "");
  const keys = { name, about, combined: `${screen.words} ${about}` };
  terms.set(screen, keys);
  return keys;
}

/** تبقى أولوية الاسم ثم المرادفات ثم الشرح. ما جمع كلمة من كل منهما يأتي أخيراً. */
export function findScreens(screens: Screen[], text: string): Screen[] {
  const typed = plain(text).split(/\s+/).filter(Boolean);
  if (!typed.length) return screens;
  const has = (where: string) => typed.every((word) => where.includes(word));
  const labels: Screen[] = [];
  const synonyms: Screen[] = [];
  const help: Screen[] = [];
  const mixed: Screen[] = [];
  for (const screen of screens) {
    const keys = termsFor(screen);
    if (!has(keys.combined)) continue;
    if (has(keys.name)) labels.push(screen);
    else if (has(screen.words)) synonyms.push(screen);
    else if (has(keys.about)) help.push(screen);
    else mixed.push(screen);
  }
  return labels.concat(synonyms, help, mixed);
}
