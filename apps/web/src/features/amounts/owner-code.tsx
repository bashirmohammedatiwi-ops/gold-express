"use client";

import type { OwnerCodeSent } from "@dahab/shared";
import { useState } from "react";
import { Button, FormError, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** موافقة في مكالمة: رمز في هاتف صاحب الحساب يقرؤه لمن يكلمه، من رسالة أو من تطبيق المصادقة */
export function OwnerCode({ id }: { id: number }) {
  const [sent, setSent] = useState<OwnerCodeSent>();
  const send = useSave(() =>
    api<OwnerCodeSent>(`/amounts/${id}/code`, { method: "POST", body: {} }),
  );
  const confirm = useSave(({ code }: Record<string, string>) =>
    api(`/amounts/${id}/confirm`, { method: "POST", body: { code } }),
  );
  const sendCode = () => send.mutate(undefined, { onSuccess: setSent });
  const isFromApp = sent?.from === "app";
  if (!sent) {
    return (
      <div className="grid gap-2">
        <Button
          variant="secondary"
          className="justify-self-start"
          busy={send.isPending}
          onClick={sendCode}
        >
          اطلب رمز الموافقة من صاحب الحساب
        </Button>
        <FormError error={send.error} />
      </div>
    );
  }
  return (
    <form onSubmit={(event) => confirm.mutate(formObject(event))} className="grid gap-3">
      <TextField
        label={
          isFromApp
            ? `الرمز في تطبيق المصادقة عند صاحب الحساب، ورقمه آخره ${sent.tail}`
            : `الرمز الذي وصل هاتف صاحب الحساب، وآخره ${sent.tail}`
        }
        name="code"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        pattern="\d{6}"
        dir="ltr"
        required
        hint={
          isFromApp
            ? "قل له الشحنة والمبلغ الجديد أولاً، ثم اطلب منه أن يقرأ الرمز"
            : "فيه الشحنة والمبلغ الجديد. اطلب منه أن يقرأه لك"
        }
        error={fieldErrors(confirm.error).code}
      />
      <FormError error={confirm.error ?? send.error} />
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" busy={confirm.isPending}>
          أكّد موافقته
        </Button>
        {!isFromApp && (
          <Button variant="quiet" busy={send.isPending} onClick={sendCode}>
            أرسل رمزاً آخر
          </Button>
        )}
      </div>
    </form>
  );
}
