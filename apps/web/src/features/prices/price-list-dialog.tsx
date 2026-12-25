"use client";

import { Dialog, FormActions, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export function PriceListDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const save = useSave((body: object) =>
    api<{ id: number }>("/price-lists", { method: "POST", body }),
  );
  return (
    <Dialog
      title="قائمة أسعار جديدة"
      description="أسعار مشتركة لمجموعة تجار. تُربط بالتاجر من ملفه."
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate(formObject(event), { onSuccess: ({ id }) => onCreated(id) })
        }
        className="grid gap-4"
      >
        <TextField label="اسم القائمة" name="name" required error={fieldErrors(save.error).name} />
        <FormActions save={save} label="إضافة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
