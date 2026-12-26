"use client";

import type { ComponentProps, ReactNode } from "react";
import { Dialog, FormActions, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** مبلغ بالدينار */
export const AmountField = (props: ComponentProps<typeof TextField>) => (
  <TextField type="number" inputMode="numeric" dir="ltr" required {...props} />
);

/** مبلغ واحد يُكتب ويُحفظ */
export function AmountDialog({
  path,
  method = "POST",
  title,
  description,
  label,
  field,
  body,
  action,
  onClose,
  children,
}: {
  path: string;
  method?: "POST" | "PUT";
  title: string;
  description: string;
  label: string;
  /** اسم المبلغ عند السيرفر */
  field: string;
  /** ما يُرسل معه */
  body?: object;
  action: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const save = useSave((amount: number) =>
    api(path, { method, body: { ...body, [field]: amount } }),
  );
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(Number(formObject(event)[field]), { onSuccess: onClose })}
        className="grid gap-4"
      >
        {children}
        <AmountField label={label} name={field} min={0} error={fieldErrors(save.error)[field]} />
        <FormActions save={save} label={action} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
