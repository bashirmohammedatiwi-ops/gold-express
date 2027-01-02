"use client";

import type { CodeSource } from "@dahab/shared";
import { useMutation } from "@tanstack/react-query";
import { TextField } from "@/components/ui";
import { send } from "./api";

interface CodeSent {
  from: CodeSource;
  /** آخر رقمين من هاتف صاحب الحساب. يغيب إذا طلبه هو */
  tail?: string;
}

/** رمز جديد من هاتف صاحب الحساب، لما لا يكفي له جهاز مفتوح. path من يطلبه */
export const useOwnerCode = (path = "/owner-code") =>
  useMutation({ mutationFn: () => send<CodeSent>(path) });

export const OwnerCodeField = ({
  sent: { from, tail },
  error,
}: {
  sent: CodeSent;
  error: string | undefined;
}) => {
  if (from === "password") {
    return (
      <TextField
        label="أكد بكلمة سرك"
        name="code"
        type="password"
        autoComplete="current-password"
        dir="ltr"
        required
        autoFocus
        error={error}
      />
    );
  }
  return (
    <TextField
      label={
        from === "app"
          ? "الرمز من تطبيق المصادقة"
          : tail
            ? `الرمز الذي وصل هاتف صاحب الحساب، وآخره ${tail}`
            : "الرمز الذي وصل هاتفك الآن"
      }
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      dir="ltr"
      required
      autoFocus
      maxLength={6}
      error={error}
    />
  );
};
