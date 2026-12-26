"use client";

import type { SubstituteCode } from "@dahab/shared";
import { Button, FormError, fieldErrors, More, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** الموظف يكلم الزبون على رقمه المسجل، ثم يعطيه رمزاً يقرؤه للمندوب الواقف أمامه */
export function HelpCourier({ number }: { number: string }) {
  const substitute = useSave(() =>
    api<SubstituteCode>(`/shipments/${number}/proof/substitute`, { method: "POST" }),
  );
  return (
    <>
      {substitute.data ? (
        <Issued issued={substitute.data} />
      ) : (
        <div className="grid gap-2">
          <p>اتصل بالرقم المسجل في الشحنة، لا برقم يعطيه المندوب. تأكد من الاسم والمبلغ أولاً.</p>
          <Button
            variant="secondary"
            className="justify-self-start"
            busy={substitute.isPending}
            onClick={() => substitute.mutate()}
          >
            تأكدت منه، أصدر رمزاً بديلاً
          </Button>
          <FormError error={substitute.error} />
        </div>
      )}
      <More label="المندوب بلا إنترنت">
        <ReadToUs number={number} />
      </More>
    </>
  );
}

function Issued({ issued: { code, expiresAt } }: { issued: SubstituteCode }) {
  return (
    <div role="status">
      <p>اقرأه للزبون، ويقرؤه هو للمندوب:</p>
      <p className="figure text-4xl tracking-[0.3em]">
        <bdi>{code}</bdi>
      </p>
      <p className="text-sm text-muted">
        لهذه الشحنة وحدها، حتى {formatMoment(expiresAt)}. ومعه صورة يلتقطها المندوب.
      </p>
    </div>
  );
}

/** يصل الزبون رمزه، ويقرؤه المندوب بالهاتف لمن يكتبه هنا */
function ReadToUs({ number }: { number: string }) {
  const send = useSave(() =>
    api<{ tail: string }>(`/shipments/${number}/proof/code`, {
      method: "POST",
      body: { to: "customer" },
    }),
  );
  const check = useSave(({ code }: Record<string, string>) =>
    api(`/shipments/${number}/proof/check`, { method: "POST", body: { code } }),
  );
  return (
    <form onSubmit={(event) => check.mutate(formObject(event))} className="grid gap-3 py-3">
      <Button
        variant="secondary"
        className="justify-self-start"
        busy={send.isPending}
        onClick={() => send.mutate()}
      >
        أرسل الرمز إلى هاتف الزبون
      </Button>
      {send.data && (
        <p role="status" className="text-sm text-muted">
          أُرسل إلى الرقم الذي آخره {send.data.tail}.
        </p>
      )}
      <TextField
        label="الرمز الذي قرأه لك المندوب"
        name="code"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        pattern="\d{4}"
        dir="ltr"
        required
        error={fieldErrors(check.error).code}
      />
      <FormError error={check.error ?? send.error} />
      <Button type="submit" className="justify-self-start" busy={check.isPending}>
        تحقق منه
      </Button>
    </form>
  );
}
