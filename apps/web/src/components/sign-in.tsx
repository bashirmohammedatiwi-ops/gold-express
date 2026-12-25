"use client";

import { PASSWORD_MIN } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Button, CopyButton, FormError, fieldErrors, Notice, TextField } from "./ui";

type Done = { onDone: () => void };

/** يربط نموذجاً بمسار في السيرفر ويرسل حقوله كما هي */
function useForm(path: string, onDone: () => void) {
  const mutation = useMutation({
    mutationFn: (body: Record<string, FormDataEntryValue>) => api(path, { method: "POST", body }),
    onSuccess: onDone,
  });
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    mutation.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return { mutation, onSubmit, errors: fieldErrors(mutation.error) };
}

export function LoginForm({ onDone }: Done) {
  const { mutation, onSubmit, errors } = useForm("/auth/login", onDone);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField
        label="رقم الموبايل"
        name="phone"
        type="tel"
        dir="ltr"
        autoComplete="username"
        placeholder="0770 123 4567"
        required
        autoFocus
        error={errors.phone}
      />
      <TextField
        label="كلمة السر"
        name="password"
        type="password"
        dir="ltr"
        autoComplete="current-password"
        required
        error={errors.password}
      />
      <FormError error={mutation.error} />
      <Button type="submit" busy={mutation.isPending} className="h-11">
        دخول
      </Button>
      <p className="text-xs text-muted">نسيت كلمة السر؟ مديرك يصدر لك كلمة مؤقتة.</p>
    </form>
  );
}

function CodeField({ error, hint }: { error?: string | undefined; hint?: string }) {
  return (
    <TextField
      label="الرمز"
      name="code"
      dir="ltr"
      autoComplete="one-time-code"
      placeholder="123456"
      required
      autoFocus
      error={error}
      hint={hint}
    />
  );
}

export function MfaForm({ onDone }: Done) {
  const { mutation, onSubmit, errors } = useForm("/auth/mfa", onDone);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <CodeField error={errors.code} hint="هاتفك مو يمك؟ اكتب أحد الرموز الاحتياطية بدله." />
      <FormError error={mutation.error} />
      <Button type="submit" busy={mutation.isPending} className="h-11">
        متابعة
      </Button>
    </form>
  );
}

export function ChangePasswordForm({ onDone }: Done) {
  const { mutation, onSubmit, errors } = useForm("/auth/password", onDone);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField
        label="كلمة السر الحالية"
        name="currentPassword"
        type="password"
        dir="ltr"
        autoComplete="current-password"
        required
        error={errors.currentPassword}
      />
      <TextField
        label="كلمة السر الجديدة"
        name="newPassword"
        type="password"
        dir="ltr"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        required
        error={errors.newPassword}
        hint={`${PASSWORD_MIN} أحرف على الأقل. جملة قصيرة تحفظها أفضل من رموز معقدة.`}
      />
      <FormError error={mutation.error} />
      <Button type="submit" busy={mutation.isPending} className="h-11">
        حفظ كلمة السر
      </Button>
    </form>
  );
}

export function MfaSetup({ onDone }: Done) {
  const [image, setImage] = useState<string>();
  const start = useMutation({
    mutationFn: async () => {
      const setup = await api<{ secret: string; uri: string }>("/auth/mfa/setup", {
        method: "POST",
      });
      setImage(await QRCode.toDataURL(setup.uri, { margin: 1, width: 400 }));
      return setup;
    },
  });
  const enable = useMutation({
    mutationFn: (code: string) =>
      api<{ recoveryCodes: string[] }>("/auth/mfa/enable", { method: "POST", body: { code } }),
  });

  if (enable.data) {
    const codes = enable.data.recoveryCodes;
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="warn">
          احفظ هذه الرموز الاحتياطية الآن، لأنها لا تظهر مرة ثانية. كل رمز يدخلك مرة واحدة إذا ضاع
          هاتفك.
        </Notice>
        <ul
          dir="ltr"
          className="grid grid-cols-2 gap-2 rounded-lg bg-page p-4 text-center font-mono text-sm"
        >
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <CopyButton text={codes.join("\n")} />
        <Button onClick={onDone} className="h-11">
          حفظتها، افتح النظام
        </Button>
      </div>
    );
  }
  if (!start.data) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          تحتاج تطبيق مصادقة في هاتفك، مثل Google Authenticator أو Microsoft Authenticator.
        </p>
        <FormError error={start.error} />
        <Button busy={start.isPending} onClick={() => start.mutate()} className="h-11">
          ابدأ الإعداد
        </Button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        enable.mutate(String(new FormData(event.currentTarget).get("code")));
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm">
        امسح هذا الرمز من تطبيق المصادقة، ثم اكتب الأرقام الستة التي يعرضها.
      </p>
      {image && (
        // biome-ignore lint/performance/noImgElement: صورة مولدة محلياً ولا تحتاج تحسيناً
        <img
          src={image}
          alt="رمز QR لإعداد التحقق بخطوتين"
          className="size-48 self-center rounded-lg border border-line"
        />
      )}
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">ما تقدر تمسح؟ اكتب المفتاح يدوياً</summary>
        <code dir="ltr" className="mt-2 block rounded bg-page p-2 break-all text-ink">
          {start.data.secret}
        </code>
      </details>
      <CodeField error={fieldErrors(enable.error).code} />
      <FormError error={enable.error} />
      <Button type="submit" busy={enable.isPending} className="h-11">
        تفعيل
      </Button>
    </form>
  );
}

export function SignOutButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const signOut = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSettled: () => {
      client.clear();
      router.replace("/login");
      router.refresh();
    },
  });
  // عند الخروج من صفحة الدخول نفسها لا يتغير العنوان، فنعيد قراءة حالة الجلسة
  useEffect(() => {
    if (signOut.isSuccess) client.resetQueries({ queryKey: ["me"] });
  }, [signOut.isSuccess, client]);
  return (
    <Button
      variant="quiet"
      busy={signOut.isPending}
      onClick={() => signOut.mutate()}
      className={className}
    >
      {children}
    </Button>
  );
}
