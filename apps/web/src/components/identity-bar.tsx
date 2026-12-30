"use client";

import clsx from "clsx";
import { LogOut } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/features/session/sign-out-button";
import { ThemeToggle } from "./theme-toggle";

const WHO = "flex min-w-0 flex-1 items-center gap-2.5 p-1";
const Who = ({ name, detail }: { name: string; detail: string }) => (
  <>
    <span
      aria-hidden
      className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold font-display font-bold text-on-gold"
    >
      {name[0]}
    </span>
    <span className="min-w-0 leading-snug wrap-anywhere lg:folded:hidden">
      <b className="block text-sm font-semibold">{name}</b>
      <span className="block text-xs text-on-brand-muted">{detail}</span>
    </span>
  </>
);

/** آخر قائمة البوابة: من دخل ولمن يعمل، والوضع الليلي والخروج */
export const IdentityBar = ({
  name,
  detail,
  account,
  logout,
}: {
  /** المتجر أو الشركة */
  name: string;
  detail: string;
  /** شاشة حسابه هو، إذا كانت له */
  account?: { href: string; label: string };
  /** مسار الخروج من جلسة هذه البوابة */
  logout: string;
}) => (
  <div className="flex items-center gap-1 border-t border-white/20 py-3 lg:folded:flex-col">
    {account ? (
      <Link
        prefetch={false}
        href={account.href}
        aria-label={account.label}
        className={clsx(WHO, "rounded-control hover:bg-white/10")}
      >
        <Who name={name} detail={detail} />
      </Link>
    ) : (
      <div className={WHO}>
        <Who name={name} detail={detail} />
      </div>
    )}
    <span className="flex shrink-0 flex-col sm:max-lg:flex-row">
      <ThemeToggle className="grid size-11 place-items-center rounded-control hover:bg-white/10 lg:size-9" />
      <SignOutButton path={logout} className="w-11 px-0! lg:size-9">
        <LogOut aria-hidden className="size-5" />
        <span className="sr-only">خروج</span>
      </SignOutButton>
    </span>
  </div>
);
