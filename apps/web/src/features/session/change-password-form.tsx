"use client";

import { PASSWORD_MIN } from "@dahab/shared";
import { Button, FormError, TextField } from "@/components/ui";
import { useSessionForm } from "./use-session-form";

export function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const { mutation, onSubmit, errors } = useSessionForm("/auth/password", onDone);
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
      <Button type="submit" busy={mutation.isPending}>
        حفظ كلمة السر
      </Button>
    </form>
  );
}
