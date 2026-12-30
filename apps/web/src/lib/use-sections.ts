import { useQuery } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { isInSection, type Section, screenAt, sectionsOf } from "./nav";
import { modulesQuery, useMe } from "./queries";

/** أقسام صاحب الحساب وشاشاتها، بلا شاشات الأقسام الاختيارية المطفأة */
export function useSections(): Section[] {
  const me = useMe();
  const modules = useQuery(modulesQuery).data;
  return useMemo(() => {
    const enabled = new Set(modules?.filter(({ isOn }) => isOn).map(({ name }) => name));
    return sectionsOf(me).flatMap((section) => {
      const screens = section.screens.filter(({ module }) => !module || enabled.has(module));
      if (screens.length === section.screens.length) return [section];
      const hiddenTarget = section.screens.some(
        ({ href, module }) => href === section.href && module && !enabled.has(module),
      );
      if (!hiddenTarget) return [{ ...section, screens }];
      const first = screens[0];
      return first ? [{ ...section, screens, href: first.href }] : [];
    });
  }, [me, modules]);
}

/** القسم المفتوح، والشاشة المفتوحة من شاشاته */
export function useOpenSection(sections: Section[]) {
  const pathname = usePathname();
  const section = sections.find((each) => isInSection(pathname, each));
  return { pathname, section, screen: section && screenAt(pathname, section.screens) };
}
