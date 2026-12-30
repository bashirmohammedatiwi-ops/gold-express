"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { AccountBar } from "@/components/account-bar";
import { Page } from "@/components/page";
import { ScreenFinder } from "@/components/screen-finder";
import { Badge, IconTile } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMenuCounts } from "@/lib/menu-counts";
import type { Section } from "@/lib/nav";
import { partsOf } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";
import { useSections } from "@/lib/use-sections";

/** «المزيد» على الهاتف: كل قسم وشاشاته تحته، ثم الحساب */
export default function MenuPage() {
  const me = useMe();
  const counts = useMenuCounts();
  return (
    <Page title="كل الأقسام" description={me.branchName ?? me.regionName ?? "الإدارة العامة"}>
      <ScreenFinder className="border-control-line bg-field text-muted" />
      {/* عمودان بترتيب القائمة الجانبية، وكل قسم بطول شاشاته بلا فراغ بجانبه */}
      <nav aria-label="كل الأقسام" className="-mb-3.5 gap-3.5 md:columns-2">
        {useSections().map((section) => (
          <SectionCard key={section.href} section={section} waiting={counts[section.href] ?? 0} />
        ))}
      </nav>
      <div className="on-blue rounded-panel bg-side px-4">
        <AccountBar />
      </div>
    </Page>
  );
}

const SectionCard = ({
  section: { href, label, icon, screens, isLong },
  waiting,
}: {
  section: Section;
  waiting: number;
}) => (
  <section className="mb-3.5 card break-inside-avoid">
    <Link href={href} className="flex min-h-19 items-center gap-3.5 px-4">
      <IconTile icon={icon} tone="brand" />
      <h2 className="flex-1 text-lg">{label}</h2>
      {waiting > 0 && <Badge tone="warn">ينتظرك {formatNumber(waiting)}</Badge>}
      <ChevronLeft aria-hidden className="size-5" />
    </Link>
    {!isLong && screens.length > 1 && (
      <div className="grid gap-3 px-4 pb-4">
        {partsOf(screens).map(([name, inPart]) => (
          <div key={name} className="grid gap-1.5">
            {name && <h3 className="text-xs font-bold text-muted">{name}</h3>}
            <ul aria-label={`شاشات ${name ?? label}`} className="flex flex-wrap gap-2">
              {inPart.map((screen) => (
                <li key={screen.href}>
                  <Link
                    href={screen.href}
                    className="flex min-h-11 items-center rounded-control bg-sand px-3.5 font-semibold hover:bg-brand-tint"
                  >
                    {screen.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    )}
  </section>
);
