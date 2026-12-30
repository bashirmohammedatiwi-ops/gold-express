"use client";

import clsx from "clsx";
import { Building2, Landmark, LogOut, MapPinned } from "lucide-react";
import Link from "next/link";
import { SignOutButton } from "@/features/session/sign-out-button";
import { useMe } from "@/lib/queries";
import { ThemeToggle } from "./theme-toggle";

export function Workplace() {
  const me = useMe();
  const place = me.branchName ?? me.regionName ?? "كل الفروع";
  const Icon = me.branchName ? Building2 : me.regionName ? MapPinned : Landmark;
  return (
    <span title={place} className="flex min-w-0 items-center gap-2 text-sm font-semibold">
      <Icon aria-hidden className="size-4.5 shrink-0 text-gold" />
      <span className="truncate">{place}</span>
    </span>
  );
}

/** صاحب الحساب والوضع الليلي والخروج. آخر القائمة على الحاسوب والهاتف */
export function AccountBar({ horizontal = false }: { horizontal?: boolean }) {
  const me = useMe();
  const place = me.branchName ?? me.regionName ?? "كل الفروع";
  return (
    <div className={clsx("flex items-center gap-1", !horizontal && "py-2 lg:folded:flex-col")}>
      <Link
        prefetch={false}
        href="/account"
        aria-label="حسابي"
        title={`${me.fullName}، ${me.roleLabel}، ${place}`}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control p-1 hover:bg-white/10"
      >
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-gold font-display font-bold text-on-gold ring-2 ring-gold/20"
        >
          {me.fullName[0]}
        </span>
        <span
          className={clsx("min-w-0 leading-snug", horizontal ? "w-28 xl:w-36" : "lg:folded:hidden")}
        >
          <b className="line-clamp-2 text-sm font-semibold">{me.fullName}</b>
          <span className="block truncate text-xs text-on-brand-muted">{me.roleLabel}</span>
          <span
            className={
              horizontal ? "sr-only" : "block truncate text-xs text-on-brand-muted lg:sr-only"
            }
          >
            {place}
          </span>
        </span>
      </Link>
      <span className={clsx("flex shrink-0", !horizontal && "lg:flex-col")}>
        <ThemeToggle className="grid size-11 place-items-center rounded-control text-on-brand-muted hover:bg-white/10 hover:text-white lg:size-9" />
        <span title="خروج">
          <SignOutButton className="w-11 px-0! lg:size-9">
            <LogOut aria-hidden className="size-4.5" />
            <span className="sr-only">خروج</span>
          </SignOutButton>
        </span>
      </span>
    </div>
  );
}
