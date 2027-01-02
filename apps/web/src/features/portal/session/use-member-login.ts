import type { MemberLogin } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";

export type Step =
  "enter" | "forgot" | "password" | "link" | "linked" | "code" | "approval" | "lost-app";

/** لكل بوابة دخولها، والخطوات نفسها */
export type LoginDoor = "merchant-app" | "carrier-app";

interface Typed {
  phone: string;
  password: string;
}

/**
 * الدخول خطوة بعد خطوة. السيرفر يقول ما بقي: كلمة بدل المؤقتة، أو ربط تطبيق المصادقة، أو رمز.
 * الكلمة تُرسل مع كل خطوة، فتبقى في الذاكرة حتى يدخل ولا تُكتب في مكان آخر.
 */
export function useMemberLogin(onIn: () => void, door: LoginDoor = "merchant-app") {
  const [step, setStep] = useState<Step>("enter");
  const [typed, setTyped] = useState<Typed>({ phone: "", password: "" });
  const [left, setLeft] = useState<MemberLogin>();
  const send = useMutation({
    mutationFn: ({
      code,
      newPassword,
      ...fields
    }: Partial<Typed> & { code?: string; newPassword?: string }) => {
      const login = { ...typed, ...fields };
      setTyped(login);
      return api<MemberLogin>(`/${door}/auth/login`, {
        method: "POST",
        body: { ...login, ...(code && { code }), ...(newPassword && { newPassword }) },
      });
    },
    onSuccess: (now, { newPassword }) => {
      if (newPassword) setTyped((login) => ({ ...login, password: newPassword }));
      setLeft(now);
      if (now.needsPassword) return setStep("password");
      if (now.setup) return setStep("link");
      if (now.needsCode) return setStep("code");
      if (now.needsApproval) return setStep("approval");
      // دخل. من ربط تطبيقه الآن يعرف ما بقي عليه قبل أن يغادر الفرع
      return step === "link" ? setStep("linked") : onIn();
    },
  });
  const go = (next: Step) => {
    send.reset();
    setStep(next);
  };
  return { step, left, phone: typed.phone, send, go };
}
export type MemberLoginFlow = ReturnType<typeof useMemberLogin>;
