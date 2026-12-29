"use client";

import { Dialog, FormActions, TextField } from "@/components/ui";
import { formObject } from "@/lib/form";

/** كتابة الرقم بدل مسحه، حيث لا يُسأل عن السبب */
export function CodeDialog({
  description,
  onScan,
  onClose,
}: {
  description: string;
  onScan: (code: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="كتابة الرقم" description={description} onClose={onClose}>
      <form
        onSubmit={(event) => {
          onScan(formObject(event).code ?? "");
          onClose();
        }}
        className="grid gap-4"
      >
        <TextField label="رقم الشحنة" name="code" dir="ltr" autoFocus required autoComplete="off" />
        <FormActions save={{ error: null, isPending: false }} label="سجّلها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
