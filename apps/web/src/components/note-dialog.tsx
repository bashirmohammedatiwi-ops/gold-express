"use client";

import type { ReactNode } from "react";
import { Dialog, FormActions, fieldErrors, Notice, TextArea } from "@/components/ui";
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
  expectedUserId,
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
  expectedUserId?: string;
  field?: string;
  onDone?: () => void;
  onClose: () => void;
}) {
  const save = useSave((note: string | undefined) =>
    api(path, {
      method: "POST",
      ...(expectedUserId && { expectedUserId }),
      body: { ...body, [field]: note },
    }),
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

/** فعل فيه اختيار ومعه سببه */
export function ChoiceNoteDialog({
  path,
  body,
  title,
  description,
  effect,
  question,
  noteIsOptional = false,
  action,
  onDone,
  onClose,
  children,
}: {
  path: string;
  body: object;
  title: string;
  description: string;
  /** ماذا يحدث بعدها */
  effect?: string;
  question: string;
  noteIsOptional?: boolean;
  action: string;
  onDone?: () => void;
  onClose: () => void;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const save = useSave((fields: object) =>
    api(path, { method: "POST", body: { ...fields, ...body } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onDone ?? onClose })}
        className="grid gap-4"
      >
        {effect && <Notice tone="neutral">{effect}</Notice>}
        {children(errors)}
        <TextArea label={question} name="note" required={!noteIsOptional} error={errors.note} />
        <FormActions save={save} label={action} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
