"use client";

import { useMutation } from "@tanstack/react-query";
import QRCode from "qrcode";
import { useState } from "react";
import { Button, CopyButton, FormError, fieldErrors, Notice, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { CodeField } from "./code-field";

/** askPassword لمن دخل سابقاً: يثبت أنه صاحب الحساب قبل ربط هاتف به */
export function MfaSetup({
  onDone,
  askPassword = false,
}: {
  onDone: () => void;
  askPassword?: boolean;
}) {
  const [image, setImage] = useState<string>();
  const start = useMutation({
    mutationFn: async (body: Record<string, string>) => {
      const setup = await api<{ secret: string; uri: string }>("/auth/mfa/setup", {
        method: "POST",
        body,
      });
      setImage(await QRCode.toDataURL(setup.uri, { margin: 1, width: 400 }));
      return setup;
    },
  });
  const enable = useMutation({
    mutationFn: (code: string) =>
      api<{ recoveryCodes: string[] }>("/auth/mfa/enable", { method: "POST", body: { code } }),
  });

  if (enable.data) return <RecoveryCodes codes={enable.data.recoveryCodes} onDone={onDone} />;
  if (!start.data) {
    return (
      <form onSubmit={(event) => start.mutate(formObject(event))} className="flex flex-col gap-4">
        <p>تحتاج تطبيق مصادقة في هاتفك، مثل Google Authenticator أو Microsoft Authenticator.</p>
        {askPassword && (
          <TextField
            label="كلمة السر"
            name="password"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            error={fieldErrors(start.error).password}
          />
        )}
        <FormError error={start.error} />
        <Button type="submit" busy={start.isPending}>
          ابدأ الإعداد
        </Button>
      </form>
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
      <p>امسح هذا الرمز من تطبيق المصادقة، ثم اكتب الأرقام الستة التي يعرضها.</p>
      {image && (
        // biome-ignore lint/performance/noImgElement: صورة مولدة محلياً ولا تحتاج تحسيناً
        <img
          src={image}
          alt="رمز QR لإعداد التحقق بخطوتين"
          className="size-48 self-center rounded-lg border border-line"
        />
      )}
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">لا تستطيع المسح؟ اكتب المفتاح يدوياً</summary>
        <code dir="ltr" className="mt-2 block rounded bg-sand p-2 break-all text-ink">
          {start.data.secret}
        </code>
      </details>
      <CodeField error={fieldErrors(enable.error).code} />
      <FormError error={enable.error} />
      <Button type="submit" busy={enable.isPending}>
        تفعيل
      </Button>
    </form>
  );
}

function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="warn">
        احفظ هذه الرموز الاحتياطية الآن، لأنها لا تظهر مرة ثانية. كل رمز يدخلك مرة واحدة إذا ضاع
        هاتفك.
      </Notice>
      <ul
        dir="ltr"
        className="grid grid-cols-2 gap-2 rounded-control bg-sand p-4 text-center font-mono"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <CopyButton text={codes.join("\n")} />
      <Button onClick={onDone}>حفظتها، افتح النظام</Button>
    </div>
  );
}
