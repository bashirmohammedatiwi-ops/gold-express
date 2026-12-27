"use client";

import type { Me } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui";
import { ChangePasswordForm } from "@/features/session/change-password-form";
import { DiamondPattern } from "@/features/session/diamond-pattern";
import { LoginForm } from "@/features/session/login-form";
import { MfaForm } from "@/features/session/mfa-form";
import { MfaSetup } from "@/features/session/mfa-setup";
import { SignOutButton } from "@/features/session/sign-out-button";
import { RequestError } from "@/lib/api";
import { meQuery } from "@/lib/queries";

const STEPS: Record<Exclude<Me["stage"], "ready">, [title: string, text: string]> = {
  device: ["هاتفك الجديد ينتظر موافقة مدير فرعك", "أره هاتفك، ثم حدّث الصفحة."],
  device_refused: [
    "لم يوافق مدير فرعك على هذا الهاتف",
    "تحتاج كلمة مؤقتة جديدة. تأخذها من فرعك وأنت حاضر.",
  ],
  mfa: ["رمز التحقق", "افتح تطبيق المصادقة في هاتفك واكتب الرمز الظاهر."],
  change_password: ["اختر كلمة سر جديدة", "الكلمة المؤقتة للدخول الأول فقط."],
  setup_mfa: ["فعّل التحقق بخطوتين", "إلزامي لحسابات الإدارة والمال، ويحدث مرة واحدة."],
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
    <main className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Brand />
          </div>
          <h1 className="text-[2rem]">{title}</h1>
          <p className="mt-2 mb-7 text-sm text-muted">{text}</p>
          <div className="flex flex-col gap-4">{body}</div>
        </div>
      </div>
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-hero p-13 on-blue lg:order-first lg:flex">
        <DiamondPattern />
        <Brand onBrand className="relative h-15" />
        <p className="relative font-display text-[2.75rem] leading-snug font-bold">
          كل شحنة لها مكان،
          <br />
          وكل دينار له صاحب.
        </p>
      </aside>
    </main>
  );
}
