"use client";

import { can, type Permission, ROLE_LABELS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Building2, History, House, LogOut, UserRound, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Brand } from "@/components/brand";
import { SignOutButton } from "@/components/sign-in";
import { Button } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { meQuery } from "@/lib/queries";

const NAV: { href: string; label: string; icon: typeof House; needs: Permission }[] = [
  { href: "/", label: "الرئيسية", icon: House, needs: "dashboard.use" },
  { href: "/branches", label: "الفروع", icon: Building2, needs: "branches.read" },
  { href: "/users", label: "المستخدمون", icon: Users, needs: "users.read" },
  { href: "/audit", label: "سجل التغييرات", icon: History, needs: "audit.read" },
];

function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">{children}</div>
    </main>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data: me, error, refetch } = useQuery(meQuery);
  const mustSignIn =
    (error instanceof RequestError && error.status === 401) || (me && me.stage !== "ready");

  useEffect(() => {
    if (mustSignIn) router.replace("/login");
  }, [mustSignIn, router]);

  if (error && !mustSignIn && !me) {
    return (
      <Centered>
        <p role="alert">{error.message}</p>
        <Button onClick={() => refetch()}>حاول مرة ثانية</Button>
      </Centered>
    );
  }
  if (!me || mustSignIn) return <Centered>لحظة…</Centered>;

  const { user } = me;
  if (!can(user.role, "dashboard.use")) {
    return (
      <Centered>
        <Brand />
        <h1 className="text-xl font-bold">أهلاً {user.fullName}</h1>
        <p className="text-sm text-muted">
          حسابك فعّال بدور «{ROLE_LABELS[user.role]}». هذه اللوحة لموظفي الإدارة والفروع، وتطبيقك
          الخاص يصير جاهزاً بخطوة لاحقة.
        </p>
        <SignOutButton>خروج</SignOutButton>
      </Centered>
    );
  }

  const place = user.branchName ?? user.regionName ?? "كل الفروع";
  const items = NAV.filter((item) => can(user.role, item.needs));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="flex flex-col bg-ink text-white lg:sticky lg:top-0 lg:h-dvh">
        <div className="flex items-center justify-between p-4 lg:p-6">
          <Brand />
          <Link href="/account" aria-label="حسابي" className="rounded-lg p-2 lg:hidden">
            <UserRound aria-hidden className="size-5" />
          </Link>
        </div>
        <nav
          aria-label="الأقسام"
          className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:pb-0"
        >
          {items.map(({ href, label, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={clsx(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
                  active ? "bg-gold font-semibold text-ink" : "text-white/80 hover:bg-ink-soft",
                )}
              >
                <Icon aria-hidden className="size-4.5" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden border-t border-white/10 p-3 lg:block">
          <Link
            href="/account"
            aria-current={pathname === "/account" ? "page" : undefined}
            className="block rounded-lg px-3 py-2 hover:bg-ink-soft"
          >
            <span className="block truncate text-sm font-medium">{user.fullName}</span>
            <span className="block truncate text-xs text-white/65">
              {ROLE_LABELS[user.role]} · {place}
            </span>
          </Link>
          <SignOutButton className="mt-1 w-full justify-start! px-3! text-white/80! hover:bg-ink-soft! hover:text-white!">
            <LogOut aria-hidden className="size-4" />
            خروج
          </SignOutButton>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
