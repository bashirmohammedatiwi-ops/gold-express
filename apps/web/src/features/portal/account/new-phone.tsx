"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Notice,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";
import { codeSourceQuery } from "../queries";

/** ينقل صاحب الحساب حسابه إلى رقم آخر: رمز يصل الجديد، ثم رمز يصل رقمه الآن */
export function NewPhone() {
  const [isOpen, setOpen] = useState(false);
  const from = useQuery(codeSourceQuery).data?.from;
  // بلا رسائل لا نعرف أن الرقم الجديد بيده، فيُنقل أمام موظف
  if (from === "app" || from === "password") {
    return <p className="text-muted">يُنقل إلى رقم آخر في فرعك، ومعك هويتك.</p>;
  }
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        غيّر رقمك
      </Button>
      {isOpen && <NewPhoneDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function NewPhoneDialog({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const [phone, setPhone] = useState("");
  const [newCode, setNewCode] = useState("");
  const askNew = useMutation({ mutationFn: () => send("/owner-phone/code", { phone }) });
  const mine = useOwnerCode();
  const move = useMutation({
    mutationFn: (code: string | undefined) => send("/owner-phone", { phone, newCode, code }, "PUT"),
    // خرج من كل أجهزته، وهذا منها
    onSuccess: () => client.resetQueries(),
  });
  const errors = { ...fieldErrors(askNew.error), ...fieldErrors(move.error) };
  const isSent = askNew.isSuccess;
  return (
    <Dialog title="رقم جديد لحسابك" onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { code } = formObject(event);
          if (!isSent) return askNew.mutate();
          if (!mine.data) return mine.mutate();
          move.mutate(code);
        }}
      >
        <Notice tone="warn">
          تحتاج الرقمين معك الآن. بعد النقل تدخل من جديد برقمك الجديد، ولا يخرج مالك يوماً كاملاً
          لحمايتك.
        </Notice>
        <TextField
          label="رقمك الجديد"
          type="tel"
          dir="ltr"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value);
            // رمز وصل رقماً آخر لا ينفع هذا
            askNew.reset();
            setNewCode("");
          }}
          required
          autoFocus
          error={errors.phone}
        />
        {isSent && (
          <TextField
            label={`الرمز الذي وصل ${phone}`}
            inputMode="numeric"
            autoComplete="one-time-code"
            dir="ltr"
            value={newCode}
            onChange={(event) => setNewCode(event.target.value)}
            maxLength={6}
            required
            autoFocus
            error={errors.newCode}
          />
        )}
        {mine.data && <OwnerCodeField sent={mine.data} error={errors.code} />}
        <FormError error={askNew.error ?? mine.error} />
        <FormActions
          save={{
            error: move.error,
            isPending: askNew.isPending || mine.isPending || move.isPending,
          }}
          label={!isSent ? "أرسل رمزاً إليه" : mine.data ? "انقل حسابي" : "أرسل رمزاً إلى رقمي الآن"}
          onCancel={onClose}
        />
        <p className="text-muted">ضاع رقمك القديم؟ اتصل بفرعك.</p>
      </form>
    </Dialog>
  );
}
