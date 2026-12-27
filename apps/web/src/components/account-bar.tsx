"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/features/session/sign-out-button";
import { useMe } from "@/lib/queries";
import { ThemeToggle } from "./theme-toggle";

/** صاحب الحساب والوضع الليلي والخروج. آخر القائمة على الحاسوب والهاتف */
export function AccountBar() {
  const me = useMe();
  return (
    <div className="flex items-center gap-1 border-t border-white/20 py-3 lg:folded:flex-col">
      <Link
        href="/account"
        aria-label="حسابي"
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control p-1 hover:bg-white/10"
      >
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold font-display font-bold text-on-gold"
        >
          {me.fullName[0]}
        </span>
        <span className="min-w-0 leading-snug wrap-anywhere lg:folded:hidden">
          <b className="block text-sm font-semibold">{me.fullName}</b>
          <span className="block text-xs text-on-brand-muted">
            {me.roleLabel}، {me.branchName ?? me.regionName ?? "كل الفروع"}
          </span>
        </span>
      </Link>
      <span className="flex shrink-0 flex-col sm:max-lg:flex-row">
        <ThemeToggle className="grid size-11 place-items-center rounded-control hover:bg-white/10 lg:size-9" />
        <SignOutButton className="w-11 px-0! lg:size-9">
          <LogOut aria-hidden className="size-5" />
          <span className="sr-only">خروج</span>
        </SignOutButton>
      </span>
    </div>
  );
}
