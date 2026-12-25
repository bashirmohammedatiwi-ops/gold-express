"use client";

import { type AgreementFile, PRICE_NOTICE_DAYS } from "@dahab/shared";
import { Dialog, FormActions, fieldErrors, TextArea, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, startOfDay } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

export function EndDialog({
  agreement,
  onClose,
}: {
  agreement: AgreementFile;
  onClose: () => void;
}) {
  const save = useSave((body: object) =>
    api(`/agreements/${agreement.id}/end`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  // بداية اليوم التالي، حتى تكتمل مدة الإشعار مهما كانت الساعة الآن
  const earliest = isoDate(PRICE_NOTICE_DAYS + 1);
  return (
    <Dialog
      title="إنهاء السعر المتفق عليه"
      description={`يُشعَر التاجر قبل ${PRICE_NOTICE_DAYS} يوماً على الأقل، ثم يرجع إلى قائمته أو السعر العام.`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { endsOn, reason } = formObject(event);
          save.mutate({ endsAt: startOfDay(endsOn), reason }, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        <TextField
          label="ينتهي في بداية يوم"
          name="endsOn"
          type="date"
          min={earliest}
          defaultValue={earliest}
          required
          error={errors.endsAt}
        />
        <TextArea label="السبب" name="reason" required error={errors.reason} />
        <FormActions save={save} label="إنهاء الاتفاق" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
