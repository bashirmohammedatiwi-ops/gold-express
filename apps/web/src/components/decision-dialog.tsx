"use client";

import type { ReactNode } from "react";
import { Dialog, FormActions, fieldErrors, Notice, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

/** موافقة على ما أعدّه موظف آخر أو رفضه، والرفض له سبب */
export function DecisionDialog({
  path,
  subject,
  description,
  effect,
  approve,
  onClose,
}: {
  path: string;
  /** ما يُقرر فيه، مثل «السعر» */
  subject: string;
  description: string;
  /** ماذا يحدث بعد الموافقة */
  effect: ReactNode;
  approve: boolean;
  onClose: () => void;
}) {
  const save = useSave((body: object) => api(path, { method: "POST", body }));
  return (
    <Dialog
      title={approve ? `الموافقة على ${subject}` : `رفض ${subject}`}
      description={description}
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate({ approve, note: formObject(event).note }, { onSuccess: onClose })
        }
        className="grid gap-4"
      >
        {approve && <Notice tone="neutral">{effect}</Notice>}
        <TextArea
          label={approve ? "ملاحظة (اختياري)" : "سبب الرفض"}
          name="note"
          required={!approve}
          error={fieldErrors(save.error).note}
        />
        <FormActions save={save} label={approve ? "أوافق" : "رفض"} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
