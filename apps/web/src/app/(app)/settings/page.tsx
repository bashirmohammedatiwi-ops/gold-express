"use client";

import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { IconTile } from "@/components/ui";
import { useOpenSection, useSections } from "@/lib/use-sections";

/** شاشات الإعدادات التي تحق لصاحب الحساب، ومع كل واحدة ما فيها */
export default function SettingsPage() {
  const screens = useOpenSection(useSections()).section?.screens ?? [];
  return (
    <ul className="grid gap-4.5 sm:grid-cols-2 xl:grid-cols-3">
      {screens.map(({ href, label, about, icon = SlidersHorizontal }) => (
        <li key={href}>
          <Link
            href={href}
            className="flex h-full items-center gap-4 rounded-panel bg-sand p-5 hover:bg-brand-tint"
          >
            <IconTile icon={icon} tone="brand" />
            <span>
              <span className="block text-lg font-bold">{label}</span>
              <span className="text-muted">{about}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
