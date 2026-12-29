"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Brand } from "@/components/brand";
import { FoldButton, SectionLink } from "@/components/side-menu";
import { ButtonLink } from "@/components/ui";
import { useMember } from "../queries";
import { MemberBar } from "./member-bar";
import { groupsFor, mayAddOrders, NEW_ORDER, sectionAt } from "./nav";
import { useWaiting } from "./waiting";

/** قائمة الحاسوب، وأول ما فيها إضافة طلب: أكثر ما يفعله التاجر */
export function PortalMenu() {
  const me = useMember();
  const pathname = usePathname();
  const waiting = useWaiting();
  const groups = groupsFor(me);
  const open = pathname === NEW_ORDER ? undefined : sectionAt(groups.flat(), pathname);
  return (
    <aside className="sticky top-0 flex h-dvh w-58 flex-col bg-side on-blue folded:w-19 max-lg:hidden">
      <div className="flex items-center justify-between gap-2 py-4 ps-5 pe-3 folded:justify-center folded:px-0">
        <Link href="/" aria-label="ذهب اكسبرس، الرئيسية" className="folded:hidden">
          <Brand onBrand />
        </Link>
        <FoldButton />
      </div>
      {mayAddOrders(me) && (
        <div className="px-3 pb-3">
          <ButtonLink
            href={NEW_ORDER}
            variant="primary"
            title="طلب جديد"
            aria-current={pathname === NEW_ORDER ? "page" : undefined}
            className="w-full folded:px-0!"
          >
            <Plus aria-hidden className="size-5" />
            <span className="folded:sr-only">طلب جديد</span>
          </ButtonLink>
        </div>
      )}
      <nav aria-label="الأقسام" className="flex-1 divide-y divide-white/15 overflow-y-auto px-3">
        {groups.map((sections) => (
          <div key={sections[0]?.href} className="grid gap-0.5 py-2 first:pt-0">
            {sections.map((section) => (
              <SectionLink
                key={section.href}
                section={section}
                isOpen={section === open}
                waiting={waiting[section.href] ?? 0}
              />
            ))}
          </div>
        ))}
      </nav>
      <div className="mx-3">
        <MemberBar />
      </div>
    </aside>
  );
}
