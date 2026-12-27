"use client";

import type { CarrierLine, CarrierVerdict } from "@dahab/shared";
import { useState } from "react";
import { ChoiceNoteDialog } from "@/components/note-dialog";
import { RadioCards } from "@/components/radio-cards";
import { Dialog, FormActions, fieldErrors, TextArea, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** نقول مبلغاً وتقول غيره. يُحسم بعد الاتصال بالزبون، ويبقى السبب في السجل */
export function CarrierVerdictDialog({
  line,
  onClose,
}: {
  line: CarrierLine;
  onClose: () => void;
}) {
  const [verdict, setVerdict] = useState<CarrierVerdict>();
  return (
    <ChoiceNoteDialog
      path={`/carrier-lines/${line.id}/decide`}
      body={{ verdict }}
      title={`كم قُبض عن ${line.number}؟`}
      description="اسأل الزبون قبل أن تختار. يدخل السطر الحساب بالمبلغ الذي تختاره"
      question="كيف تأكدت؟"
      action="احسمه"
      onClose={onClose}
    >
      {() => (
        <RadioCards
          title="المبلغ الصحيح"
          name="verdict"
          chosen={verdict}
          onChoose={setVerdict}
          options={[
            { value: "ours", label: formatNumber(line.cash), about: "مبلغنا نحن" },
            {
              value: "theirs",
              label: formatNumber(line.saidCash ?? 0),
              about: "ما تقوله الشركة",
            },
          ]}
        />
      )}
    </ChoiceNoteDialog>
  );
}

/** لا تُحسب عليها وحدها: قد تتفق الشركتان على غير ذلك */
export function CarrierLossDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const save = useSave((body: object) => api(`/carriers/${id}/losses`, { method: "POST", body }));
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="ضاعت عندها شحنة"
      description="يُضاف المبلغ إلى ما عليها، ويُسوّى مع غيره. إذا وُجدت يُرفع عنها."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { amount, ...rest } = formObject(event);
          save.mutate({ ...rest, amount: numberOrNull(amount) }, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        <TextField label="رقم الشحنة" name="number" dir="ltr" required error={errors.number} />
        <TextField
          label="المبلغ الذي تتحمله"
          name="amount"
          type="number"
          min={1}
          dir="ltr"
          required
          error={errors.amount}
        />
        <TextArea label="على ماذا اتفقتما؟" name="note" required error={errors.note} />
        <FormActions save={save} label="احسبه عليها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
