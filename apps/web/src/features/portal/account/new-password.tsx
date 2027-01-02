"use client";

import { PASSWORD_MIN } from "@dahab/shared";
import { useState } from "react";
import { Button, Dialog, FormActions, fieldErrors, Notice, TextField } from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";

/** يبدّل كلمته وهو داخل، فيخرج كل جهاز غير هذا */
export function NewPassword() {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        غيّر كلمة السر
      </Button>
      {isOpen && <NewPasswordDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function NewPasswordDialog({ onClose }: { onClose: () => void }) {
  const [isDifferent, setDifferent] = useState(false);
  const save = useSave((body: object) => send("/own-password", body));
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="كلمة سر جديدة" onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { again, ...body } = formObject(event);
          setDifferent(body.newPassword !== again);
          if (body.newPassword === again) save.mutate(body, { onSuccess: onClose });
        }}
      >
        <Notice tone="neutral">تخرج من أجهزتك الأخرى كلها، وتبقى داخلاً من هذا الجهاز.</Notice>
        <TextField
          label="كلمة السر الحالية"
          name="currentPassword"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          required
          autoFocus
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
          hint={`${PASSWORD_MIN} أحرف على الأقل. لا تقلها لأحد، ولا لموظفنا.`}
          error={errors.newPassword}
        />
        <TextField
          label="اكتبها مرة ثانية"
          name="again"
          type="password"
          dir="ltr"
          autoComplete="new-password"
          required
          error={isDifferent ? "لا تشبه الأولى" : undefined}
        />
        <FormActions save={save} label="غيّرها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
