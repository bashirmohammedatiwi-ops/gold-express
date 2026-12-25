"use client";

import { Button, FormError } from "@/components/ui";
import { CodeField } from "./code-field";
import { useSessionForm } from "./use-session-form";

export function MfaForm({ onDone }: { onDone: () => void }) {
  const { mutation, onSubmit, errors } = useSessionForm("/auth/mfa", onDone);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <CodeField error={errors.code} hint="هاتفك ليس معك؟ اكتب أحد الرموز الاحتياطية بدله." />
      <FormError error={mutation.error} />
      <Button type="submit" busy={mutation.isPending}>
        متابعة
      </Button>
    </form>
  );
}
