"use client";

import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { IconTile } from "@/components/ui";
import { RecoveryPanel } from "@/features/settings/recovery-panel";
import { permitted } from "@/lib/nav";
import { SETTINGS_TABS } from "@/lib/nav-tabs";
import { useMe } from "@/lib/queries";

/** شاشات الإعدادات التي تحق لصاحب الحساب، ومع كل واحدة ما فيها */
export default function SettingsPage() {
  const screens = permitted(useMe(), SETTINGS_TABS);
  return (
    <>
      <RecoveryPanel />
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
    </>
  );
}
