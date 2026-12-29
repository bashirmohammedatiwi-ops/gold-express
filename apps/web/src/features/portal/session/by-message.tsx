"use client";

import { PASSWORD_MIN } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button, CheckLine, FormError, fieldErrors, Notice, TextField } from "@/components/ui";
import { CodeField } from "@/features/session/code-field";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import type { LoginDoor } from "./use-member-login";

/** أول مرة، أو نسي كلمته: رمز إلى هاتفه، ثم كلمة جديدة */
export function ByMessage({
  phone: known,
  onIn,
  door = "merchant-app",
}: {
  phone: string;
  onIn: () => void;
  door?: LoginDoor;
}) {
  const [phone, setPhone] = useState<string>();
  const [isAgain, setAgain] = useState(false);
  const [isShown, setShown] = useState(false);
  const ask = useMutation({
    mutationFn: (to: string) => api(`/${door}/auth/code`, { method: "POST", body: { phone: to } }),
    onSuccess: (_, to) => setPhone(to),
  });
  const choose = useMutation({
    mutationFn: (body: object) => api(`/${door}/auth/password`, { method: "POST", body }),
    onSuccess: onIn,
  });
  if (phone === undefined) {
    return (
      <form
        onSubmit={(event) => ask.mutate(formObject(event).phone ?? "")}
        className="flex flex-col gap-4"
      >
        <TextField
          label="رقم الموبايل"
          name="phone"
          type="tel"
          dir="ltr"
          autoComplete="username"
          placeholder="0770 123 4567"
          defaultValue={known}
          required
          autoFocus
          error={fieldErrors(ask.error).phone}
        />
        <FormError error={ask.error} />
        <Button type="submit" busy={ask.isPending}>
          أرسل الرمز
        </Button>
      </form>
    );
  }
  const errors = fieldErrors(choose.error);
  return (
    <form
      onSubmit={(event) => choose.mutate({ ...formObject(event), phone })}
      className="flex flex-col gap-4"
    >
      {/* لا نقول إن كان الرقم معروفاً، فلا يُجرَّب ليُعرف من يعمل عندنا */}
      <Notice tone="neutral">
        {isAgain && "طلبت رمزاً آخر، فاكتب آخر رمز وصلك. "}
        إذا كان <bdi dir="ltr">{phone}</bdi> مسجلاً عندنا وصله رمز الآن.
      </Notice>
      <CodeField error={errors.code} />
      <TextField
        label="كلمة السر الجديدة"
        name="password"
        type={isShown ? "text" : "password"}
        dir="ltr"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        required
        error={errors.password}
        hint={`${PASSWORD_MIN} أحرف على الأقل`}
      />
      {/* تُكتب مرة واحدة، فيراها قبل أن يحفظها بدل أن يكتبها مرتين */}
      <CheckLine checked={isShown} onChange={setShown}>
        أظهر كلمة السر
      </CheckLine>
      <FormError error={choose.error ?? ask.error} />
      <Button type="submit" busy={choose.isPending}>
        احفظ وادخل
      </Button>
      <Button
        variant="secondary"
        busy={ask.isPending}
        onClick={() => ask.mutate(phone, { onSuccess: () => setAgain(true) })}
      >
        أرسل رمزاً آخر
      </Button>
    </form>
  );
}
