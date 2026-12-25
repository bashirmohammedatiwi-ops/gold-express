"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, Suspense, useEffect } from "react";
import { Brand } from "@/components/brand";
import { SideMenu } from "@/components/side-menu";
import { Button } from "@/components/ui";
import { SignOutButton } from "@/features/session/sign-out-button";
import { RequestError } from "@/lib/api";
import { meQuery } from "@/lib/queries";

function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">{children}</div>
    </main>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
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
  if (!can(user, "dashboard.use")) {
    return (
      <Centered>
        <Brand className="self-center!" />
        <h1 className="text-xl">أهلاً {user.fullName}</h1>
        <p className="text-muted">
          حسابك فعّال بدور «{user.roleLabel}». هذه اللوحة لموظفي الإدارة والفروع، وتطبيقك الخاص يصير
          جاهزاً بخطوة لاحقة.
        </p>
        <SignOutButton>خروج</SignOutButton>
      </Centered>
    );
  }

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)]">
      <SideMenu me={user} />
      <main className="min-w-0">
        <Suspense>{children}</Suspense>
      </main>
    </div>
  );
}
