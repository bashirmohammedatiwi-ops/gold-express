"use client";

import type { AgreementFile } from "@dahab/shared";
import { Dialog, FormActions, fieldErrors, Notice, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";

export function DecisionDialog({
  agreement,
  approve,
  onClose,
}: {
  agreement: AgreementFile;
  approve: boolean;
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(`/agreements/${agreement.id}/decision`, { method: "POST", body }),
  );
  const { raisedAreas, raisesReturnFee } = agreement.impact;
  return (
    <Dialog
      title={approve ? "الموافقة على السعر" : "رفض السعر"}
      description={`سعر ${agreement.storeName ?? agreement.merchantName}، أعدّه ${agreement.preparedByName}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate({ approve, note: formObject(event).note }, { onSuccess: onClose })
        }
        className="grid gap-4"
      >
        {approve && (
          <Notice tone="neutral">
            {raisedAreas > 0 || raisesReturnFee
              ? "فيه رفع على التاجر، فبعد موافقتك ينتظر قبوله."
              : "يسري على الشحنات الجديدة فقط، وينهي الاتفاق السابق إن وُجد."}
          </Notice>
        )}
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
