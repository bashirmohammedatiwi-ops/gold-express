"use client";

import clsx from "clsx";
import { Star } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useMe } from "@/lib/queries";
import { type Screen, useScreens } from "@/lib/screens";
import { SectionStrip } from "./section-strip";

const changed = "staff-favorites-changed";
function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener("storage", update);
  };
}

export function useFavorites() {
  const key = `staff-favorites:${useMe().id}`;
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const saved = useMemo(() => {
    let saved: string[] = [];
    try {
      const rows: unknown = JSON.parse(raw ?? "[]");
      if (Array.isArray(rows))
        saved = [...new Set(rows.filter((row): row is string => typeof row === "string"))];
    } catch {
      /* تجاهل تفضيلات تالفة */
    }
    return saved;
  }, [raw]);
  const save = useCallback(
    (next: string[]) => {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event(changed));
    },
    [key],
  );
  return { saved, save };
}

// الرابط والعنوان من فهرس الموظف الحالي وحده، حتى لو تبدّل دوره على الجهاز نفسه.
export function favoritesOf(screens: Screen[], saved: string[]) {
  const index = new Map(screens.map((screen) => [screen.href, screen]));
  return saved.flatMap((href) => index.get(href) ?? []);
}

export function StaffFavorites({ horizontal = false }: { horizontal?: boolean }) {
  const { saved } = useFavorites();
  return saved.length ? <Links saved={saved} horizontal={horizontal} /> : null;
}

function Links({ saved, horizontal }: { saved: string[]; horizontal: boolean }) {
  const pinned = favoritesOf(useScreens(), saved);
  const path = usePathname();
  if (!pinned.length) return null;
  const links = pinned.map(({ href, label, section }) => (
    <li key={href}>
      <Link
        href={href}
        prefetch={false}
        aria-current={path === href ? "page" : undefined}
        title={section ? `${section} · ${label}` : label}
        className={clsx(
          "flex min-h-10 items-center gap-2 rounded-control px-3 text-sm font-semibold hover:bg-white/10 focus-visible:outline-white",
          path === href ? "bg-white/15 text-white" : "text-on-brand-muted",
        )}
      >
        <Star aria-hidden className="size-4 shrink-0 fill-gold text-gold" />
        <span className={horizontal ? "whitespace-nowrap" : "truncate"}>{label}</span>
      </Link>
    </li>
  ));
  return horizontal ? (
    <SectionStrip
      label="شاشاتي المفضلة"
      active={path}
      className="mx-2 border-t border-white/10 lg:mx-4"
    >
      {links}
    </SectionStrip>
  ) : (
    <nav
      aria-label="شاشاتي المفضلة"
      className="mx-3 mb-2 max-h-[23dvh] shrink-0 overflow-y-auto border-b border-white/15 pb-2 [scrollbar-width:thin] folded:hidden"
    >
      <ul>{links}</ul>
    </nav>
  );
}
