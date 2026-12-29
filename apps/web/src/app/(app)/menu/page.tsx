"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { AccountBar } from "@/components/account-bar";
import { Page } from "@/components/page";
import { ScreenFinder } from "@/components/screen-finder";
import { IconTile } from "@/components/ui";
import type { Section } from "@/lib/nav";
import { partsOf } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";
import { useSections } from "@/lib/use-sections";

/** «المزيد» على الهاتف: كل قسم وشاشاته تحته، ثم الحساب */
export default function MenuPage() {
  const me = useMe();
  return (
    <Page title="كل الأقسام" description={me.branchName ?? me.regionName ?? "الإدارة العامة"}>
      <ScreenFinder className="border-control-line bg-field text-muted" />
      <nav aria-label="كل الأقسام" className="grid gap-3.5 md:grid-cols-2">
        {useSections().map((section) => (
          <SectionCard key={section.href} section={section} />
        ))}
      </nav>
      <div className="on-blue rounded-panel bg-side px-4">
        <AccountBar />
      </div>
    </Page>
  );
}

const SectionCard = ({ section: { href, label, icon, screens, isLong } }: { section: Section }) => (
  <section className="card">
    <Link href={href} className="flex min-h-19 items-center gap-3.5 px-4">
      <IconTile icon={icon} tone="brand" />
      <h2 className="flex-1 text-lg">{label}</h2>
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
