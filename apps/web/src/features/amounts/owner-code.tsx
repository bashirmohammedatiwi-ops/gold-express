"use client";

import { useState } from "react";
import { Button, FormError, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** موافقة في مكالمة: يصل الرمز هاتف صاحب الحساب وفيه المبلغ، ويقرؤه لمن يكلمه */
export function OwnerCode({ id }: { id: number }) {
  const [tail, setTail] = useState<string>();
  const send = useSave(() =>
    api<{ tail: string }>(`/amounts/${id}/code`, { method: "POST", body: {} }),
  );
  const confirm = useSave(({ code }: Record<string, string>) =>
    api(`/amounts/${id}/confirm`, { method: "POST", body: { code } }),
  );
  const sendCode = () =>
    send.mutate(undefined, { onSuccess: ({ tail: sentTo }) => setTail(sentTo) });
  if (!tail) {
    return (
      <div className="grid gap-2">
        <Button
          variant="secondary"
          className="justify-self-start"
          busy={send.isPending}
          onClick={sendCode}
        >
          أرسل رمز الموافقة إلى صاحب الحساب
        </Button>
        <FormError error={send.error} />
      </div>
    );
  }
  return (
    <form onSubmit={(event) => confirm.mutate(formObject(event))} className="grid gap-3">
      <TextField
        label={`الرمز الذي وصل هاتف صاحب الحساب، وآخره ${tail}`}
        name="code"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        pattern="\d{6}"
        dir="ltr"
        required
        hint="فيه الشحنة والمبلغ الجديد. اطلب منه أن يقرأه لك"
        error={fieldErrors(confirm.error).code}
      />
      <FormError error={confirm.error ?? send.error} />
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" busy={confirm.isPending}>
          أكّد موافقته
        </Button>
        <Button variant="quiet" busy={send.isPending} onClick={sendCode}>
          أرسل رمزاً آخر
        </Button>
      </div>
    </form>
  );
}
