"use client";

import { Dialog, FormActions, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** فعل لا يُقبل بلا سبب مكتوب، ويبقى السبب في السجل */
export function NoteDialog({
  path,
  title,
  description,
  label,
  action,
  onDone,
  onClose,
  body,
  field = "note",
}: {
  path: string;
  title: string;
  description?: string;
  /** سؤال الحقل */
  label: string;
  /** نص الزر، يقول ما سيحدث */
  action: string;
  /** ما يُرسل مع السبب */
  body?: object;
  /** اسم النص عند السيرفر */
  field?: string;
  onDone?: () => void;
  onClose: () => void;
}) {
  const save = useSave((note: string | undefined) =>
    api(path, { method: "POST", body: { ...body, [field]: note } }),
  );
  return (
    <Dialog title={title} {...(description ? { description } : {})} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onDone ?? onClose })}
        className="grid gap-4"
      >
        <TextArea label={label} name="note" required error={fieldErrors(save.error)[field]} />
        <FormActions save={save} label={action} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
