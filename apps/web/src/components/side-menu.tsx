"use client";

import type { Me } from "@dahab/shared";
import clsx from "clsx";
import { LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { SignOutButton } from "@/features/session/sign-out-button";
import { isInSection, sectionsOf } from "@/lib/nav";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";

const ON_SIDE = "text-white/85 hover:bg-white/10 hover:text-white";

/** القائمة الجانبية. على الهاتف شريط علوي يفتحها */
export function SideMenu({ me }: { me: Me["user"] }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const place = me.branchName ?? me.regionName ?? "كل الفروع";
  return (
    <aside
      className={clsx(
        "z-30 flex flex-col bg-side on-blue max-lg:sticky max-lg:top-0 lg:sticky lg:top-0 lg:h-dvh",
        "border-e border-white/20",
        menuOpen && "max-lg:max-h-dvh max-lg:overflow-y-auto",
      )}
    >
      <div className="flex items-center justify-between px-4 py-3 lg:px-6 lg:py-5">
        <Link href="/" aria-label="ذهب اكسبرس، الرئيسية">
          <Brand onBrand />
        </Link>
        <button
          type="button"
          aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          className="-me-2 grid size-11 place-items-center rounded-control lg:hidden"
        >
          {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
      </div>
      <div className={clsx("flex-1 flex-col lg:flex", menuOpen ? "flex" : "hidden")}>
        <nav aria-label="الأقسام" className="flex flex-1 flex-col gap-1 px-3.5">
          {sectionsOf(me).map(({ href, label, icon: Icon }) => {
            const active = isInSection(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={clsx(
                  "flex h-11 items-center gap-2.5 rounded-control px-2.5",
                  active ? "bg-brand-deep font-semibold" : ON_SIDE,
                )}
              >
                <span
                  aria-hidden
                  className={clsx("mx-0.5 size-2 rotate-45", active && "bg-gold")}
                />
                <Icon aria-hidden className="size-5" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mx-3.5 flex items-center gap-1 border-t border-white/20 py-3.5">
          <Link
            href="/account"
            aria-label="حسابي"
            onClick={() => setMenuOpen(false)}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control p-1 hover:bg-white/10"
          >
            <span
              aria-hidden
              className="grid size-9 shrink-0 place-items-center rounded-control bg-gold font-display font-bold text-[#12163a]"
            >
              {me.fullName[0]}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-semibold">{me.fullName}</span>
              <span className="block text-xs text-on-brand-muted">
                {me.roleLabel}، {place}
              </span>
            </span>
          </Link>
          <span className="flex flex-col">
            <ThemeToggle
              className={clsx("grid size-11 place-items-center rounded-control", ON_SIDE)}
            />
            <SignOutButton className={clsx("size-11! px-0!", ON_SIDE)}>
              <LogOut aria-hidden className="size-5" />
              <span className="sr-only">خروج</span>
            </SignOutButton>
          </span>
        </div>
      </div>
    </aside>
  );
}
