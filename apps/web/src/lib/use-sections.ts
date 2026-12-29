import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { isInSection, type Section, screenAt, sectionsOf } from "./nav";
import { modulesQuery, useMe } from "./queries";

/** أقسام صاحب الحساب وشاشاتها، بلا شاشات الأقسام الاختيارية المطفأة */
export function useSections(): Section[] {
  const modules = useQuery(modulesQuery).data ?? [];
  const isOff = (module: string) => !modules.some(({ name, isOn }) => name === module && isOn);
  return sectionsOf(useMe()).flatMap((section) => {
    const screens = section.screens.filter(({ module }) => !module || !isOff(module));
    const hiddenTarget = section.screens.some(
      ({ href, module }) => href === section.href && module && isOff(module),
    );
    if (!hiddenTarget) return [{ ...section, screens }];
    const first = screens[0];
    return first ? [{ ...section, screens, href: first.href }] : [];
  });
}

/** القسم المفتوح، والشاشة المفتوحة من شاشاته */
export function useOpenSection(sections: Section[]) {
  const pathname = usePathname();
  const section = sections.find((each) => isInSection(pathname, each));
  return { pathname, section, screen: section && screenAt(pathname, section.screens) };
}
