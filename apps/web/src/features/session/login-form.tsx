"use client";

import { Button, FormError, TextField } from "@/components/ui";
import { useSessionForm } from "./use-session-form";

export function LoginForm({ onDone }: { onDone: () => void }) {
  const { mutation, onSubmit, errors } = useSessionForm("/auth/login", onDone);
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
      <Button type="submit" busy={mutation.isPending}>
        دخول
      </Button>
      <p className="text-xs text-muted">نسيت كلمة السر؟ مديرك يصدر لك كلمة مؤقتة.</p>
    </form>
  );
}
