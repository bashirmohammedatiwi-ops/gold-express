"use client";

import type { Me } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Button } from "@/components/ui";
import { ChangePasswordForm } from "@/features/session/change-password-form";
import { EntryFrame } from "@/features/session/entry-frame";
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
    <EntryFrame
      title={title}
      text={text}
      motto={
        <>
          كل شحنة لها مكان،
          <br />
          وكل دينار له صاحب.
        </>
      }
    >
      {body}
    </EntryFrame>
  );
}
