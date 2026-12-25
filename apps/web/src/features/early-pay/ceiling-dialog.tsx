"use client";

import { Dialog, FormActions, fieldErrors, TextArea, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** طلب «عند التسليم» لتاجر، أو الموافقة عليه. كلاهما سقف وسبب */
export function CeilingDialog({
  path,
  title,
  description,
  ceiling,
  action,
  onClose,
}: {
  path: string;
  title: string;
  description: string;
  /** المقترح أو المطلوب */
  ceiling: number;
  action: string;
  onClose: () => void;
}) {
  const save = useSave((form: Record<string, string>) =>
    api(path, { method: "POST", body: { ceiling: Number(form.ceiling), note: form.note } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={title} description={description} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="السقف"
          hint="أكثر ما يُدفع له قبل أن يصل نقده"
          name="ceiling"
          type="number"
          inputMode="numeric"
          min={1}
          dir="ltr"
          required
          defaultValue={ceiling || ""}
          error={errors.ceiling}
        />
        <TextArea label="السبب" hint="يلزم إذا خالف رأي النظام" name="note" error={errors.note} />
        <FormActions save={save} label={action} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
