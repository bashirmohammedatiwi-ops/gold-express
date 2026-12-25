"use client";

import type { Me } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Brand } from "@/components/brand";
import {
  ChangePasswordForm,
  LoginForm,
  MfaForm,
  MfaSetup,
  SignOutButton,
} from "@/components/sign-in";
import { Button } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { meQuery } from "@/lib/queries";

const STEPS: Record<Exclude<Me["stage"], "ready">, [title: string, text: string]> = {
  mfa: ["رمز التحقق", "افتح تطبيق المصادقة في هاتفك واكتب الرمز الظاهر."],
  change_password: ["اختر كلمة سر جديدة", "الكلمة المؤقتة للدخول الأول فقط."],
  setup_mfa: ["فعّل التحقق بخطوتين", "إلزامي لحسابات الإدارة والمال، وتسويه مرة واحدة."],
};

export default function LoginPage() {
  const router = useRouter();
  const client = useQueryClient();
  // بلا تحديث تلقائي عند الرجوع للنافذة، حتى لا تختفي الرموز الاحتياطية قبل حفظها
  const {
    data: me,
    error,
    isPending,
    refetch,
  } = useQuery({
    ...meQuery,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const signedOut = error instanceof RequestError && error.status === 401;
  const stage = signedOut ? undefined : me?.stage;

  useEffect(() => {
    if (stage === "ready") router.replace("/");
  }, [stage, router]);

  const advance = () => client.resetQueries({ queryKey: meQuery.queryKey });

  let title = "تسجيل الدخول";
  let text = "ادخل برقم موبايلك وكلمة السر.";
  let body: ReactNode;
  if (isPending || stage === "ready") {
    return <main className="grid min-h-dvh place-items-center text-sm text-muted">لحظة…</main>;
  }
  if (error && !signedOut) {
    title = "النظام غير متاح الآن";
    text = error.message;
    body = <Button onClick={() => refetch()}>حاول مرة ثانية</Button>;
  } else if (stage) {
    [title, text] = STEPS[stage];
    body = (
      <>
        {stage === "mfa" && <MfaForm onDone={advance} />}
        {stage === "change_password" && <ChangePasswordForm onDone={advance} />}
        {stage === "setup_mfa" && <MfaSetup onDone={advance} />}
        <SignOutButton className="self-center">الدخول بحساب آخر</SignOutButton>
      </>
    );
  } else {
    body = <LoginForm onDone={advance} />;
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1fr_minmax(24rem,34rem)]">
      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Brand />
          </div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="mt-2 mb-7 text-sm text-muted">{text}</p>
          <div className="flex flex-col gap-4">{body}</div>
        </div>
      </div>
      <aside className="hidden flex-col justify-between bg-ink p-12 text-white lg:flex">
        <Brand />
        <p className="text-4xl leading-snug font-bold">
          كل شحنة إلها مكان،
          <br />
          وكل دينار إله <span className="text-gold">صاحب</span>.
        </p>
        <p className="text-sm text-white/65">نظام داخلي لموظفي الشركة وفروعها.</p>
      </aside>
    </main>
  );
}
