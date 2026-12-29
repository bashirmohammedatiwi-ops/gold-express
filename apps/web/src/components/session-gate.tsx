"use client";

import { can, type Me } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { SignOutButton } from "@/features/session/sign-out-button";
import { WorkBar } from "@/features/session/work-bar";
import { RequestError } from "@/lib/api";
import { meQuery } from "@/lib/queries";
import { Brand } from "./brand";
import { Button } from "./ui";

export function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-4 text-center">{children}</div>
    </main>
  );
}

/** ما بعده لا يُعرض إلا لموظف دخل. غيره يُحوَّل إلى الدخول، أو يُقال له أين عمله */
export function SessionGate({ children }: { children: ReactNode }) {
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
  return can(me.user, "dashboard.use") ? children : <NoDashboard user={me.user} />;
}

function NoDashboard({ user }: { user: Me["user"] }) {
  return (
    <Centered>
      <WorkBar />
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
